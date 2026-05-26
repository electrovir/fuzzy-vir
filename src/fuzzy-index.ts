import {
    applyBrand,
    type Branded,
    createArray,
    mergeDefinedProperties,
    type PartialWithUndefined,
} from '@augment-vir/common';

/**
 * All tunable parameters of {@link FuzzyIndex}. Every field has a default; the constructor's
 * `options` argument is itself optional.
 *
 * @category Options
 */
export type FuzzyIndexOptions = {
    /**
     * Maximum number of leading characters of an input considered when computing its fuzzy
     * fingerprint. Anything past this is ignored. Larger values give finer-grained matching at the
     * cost of more work per call.
     */
    maxInputLength: number;
    /**
     * Sliding-window size used to break an input into character n-gram shingles before hashing.
     * Larger values tolerate more local noise; smaller values catch finer-grained similarity.
     * Ignored when a custom {@link FuzzyIndexOptions.shingle} function is supplied.
     */
    shingleSize: number;
    /**
     * Custom shingle generator. Replaces the default character n-gram strategy. Useful when you
     * want to shingle by words, tokens, or anything else.
     */
    shingle: ((input: string) => ReadonlyArray<string>) | undefined;
    /**
     * Number of LSH bands. Each band is checked independently for a collision. Together with
     * {@link FuzzyIndexOptions.rowsPerBand} this controls the similarity threshold: `threshold ≈ (1
     * / bandCount) ^ (1 / rowsPerBand)`. With 16 bands × 4 rows the threshold sits right around 0.5
     * Jaccard similarity.
     */
    bandCount: number;
    /**
     * Number of MinHash signature elements per LSH band. The total signature size is `bandCount *
     * rowsPerBand`. See {@link FuzzyIndexOptions.bandCount} for the threshold relationship.
     */
    rowsPerBand: number;
    /**
     * Maximum number of distinct clusters tracked in the index. When the limit is reached, the
     * oldest cluster is evicted FIFO on insert (firing {@link FuzzyIndexOptions.onEvict}).
     */
    maxIndexSize: number;
    /**
     * Called when a cluster is evicted from the index, either by capacity overflow or by an
     * explicit `delete` call. Receives the canonical cluster key.
     */
    onEvict: ((clusterKey: FuzzyIndexKey) => void) | undefined;
    /**
     * Produces the canonical cluster key for a brand-new cluster. By default the first
     * `maxInputLength` characters of the originating input are used.
     */
    clusterKeyFor: ((input: string) => string | FuzzyIndexKey) | undefined;
    /** Hash permutation seed. Changing it shifts which inputs collide first; defaults are stable. */
    seed: number;
};

/**
 * Branded string identifying a cluster within a {@link FuzzyIndex}. Only values obtained from
 * `insert`, `findKey`, or `clusterOrder` are valid `FuzzyIndexKey`s — this prevents arbitrary
 * strings from being passed to `deleteKey`.
 *
 * @category Internal
 */
export type FuzzyIndexKey = Branded<string, 'fuzzy-index-key'>;

/**
 * Default values for {@link FuzzyIndexOptions}.
 *
 * @category Options
 */
export const defaultFuzzyIndexOptions: FuzzyIndexOptions = {
    maxInputLength: 500,
    shingleSize: 4,
    shingle: undefined,
    bandCount: 16,
    rowsPerBand: 4,
    maxIndexSize: 1000,
    onEvict: undefined,
    clusterKeyFor: undefined,
    seed: 0x12_34_56_78,
};

const fnvPrime = 0x01_00_01_93;
const fnvOffsetBasis = 0x81_1c_9d_c5;
const initialSignatureValue = 0xff_ff_ff_ff;

function hashShingle(shingle: string): number {
    let h = fnvOffsetBasis;
    for (let i = 0; i < shingle.length; i++) {
        /* node:coverage ignore next */
        h ^= shingle.codePointAt(i) || 0;
        h = Math.imul(h, fnvPrime);
    }
    return h >>> 0;
}

function deriveHashSeeds(
    seed: number,
    count: number,
): ReadonlyArray<
    readonly [
        seedA: number,
        seedB: number,
    ]
> {
    return createArray(count, (index) => {
        const seedA = (Math.imul((index + 1) ^ seed, 2_654_435_761) | 1) >>> 0;
        const seedB = Math.imul((index + 1) ^ seed, -1_640_531_535) >>> 0;
        return [
            seedA,
            seedB,
        ] as const;
    });
}

function validateOptions(options: Readonly<FuzzyIndexOptions>): void {
    const positives = {
        maxInputLength: options.maxInputLength,
        shingleSize: options.shingleSize,
        bandCount: options.bandCount,
        rowsPerBand: options.rowsPerBand,
        maxIndexSize: options.maxIndexSize,
    };
    Object.entries(positives).forEach(
        ([
            name,
            value,
        ]) => {
            if (!Number.isFinite(value) || value <= 0 || !Number.isInteger(value)) {
                throw new Error(
                    `FuzzyIndex option ${name} must be a positive integer; got ${String(value)}.`,
                );
            }
        },
    );
}

/**
 * A fuzzy-matching string index backed by MinHash + LSH. Inputs with high Jaccard similarity over
 * their shingles collapse onto the same cluster key. Lookup, insert, and delete are O(`bandCount`)
 * in the number of tracked clusters.
 *
 * @category Main
 */
export class FuzzyIndex {
    protected readonly options: FuzzyIndexOptions;
    protected readonly signatureSize: number;
    protected readonly hashSeeds: ReadonlyArray<
        readonly [
            seedA: number,
            seedB: number,
        ]
    >;
    /** Strategy for breaking an input into shingles before hashing. */
    protected readonly shingleStrategy = (input: string): ReadonlyArray<string> => {
        const truncated = input.slice(0, this.options.maxInputLength);
        return truncated.length < this.options.shingleSize
            ? [truncated]
            : createArray(truncated.length - this.options.shingleSize + 1, (start) =>
                  truncated.slice(start, start + this.options.shingleSize),
              );
    };
    /** Strategy for producing the canonical cluster key of a brand-new cluster. */
    protected readonly canonicalize = (input: string): string => {
        return input.slice(0, this.options.maxInputLength);
    };
    protected readonly lshIndex = new Map<string, FuzzyIndexKey>();
    protected readonly clusterBandKeys = new Map<FuzzyIndexKey, ReadonlyArray<string>>();
    /** Cluster keys in insertion order. The first entry is the oldest. */
    public readonly clusterOrder: FuzzyIndexKey[] = [];

    constructor(userOptions: Readonly<PartialWithUndefined<FuzzyIndexOptions>> = {}) {
        const options = mergeDefinedProperties(defaultFuzzyIndexOptions, userOptions);
        validateOptions(options);
        this.options = options;
        this.signatureSize = options.bandCount * options.rowsPerBand;
        this.hashSeeds = deriveHashSeeds(options.seed, this.signatureSize);
        if (options.shingle) {
            this.shingleStrategy = options.shingle;
        }

        if (options.clusterKeyFor) {
            this.canonicalize = options.clusterKeyFor;
        }
    }

    /**
     * Inserts an input into the index and returns its cluster key, creating a new cluster if no
     * similar one exists. The first input to a new cluster sets that cluster's canonical key.
     */
    public insert(input: string): FuzzyIndexKey {
        const existing = this.findKey(input);
        if (existing != undefined) {
            return existing;
        } else if (!input) {
            return applyBrand<FuzzyIndexKey>('');
        }

        const bandKeys = this.computeBandKeys(this.computeSignature(input));
        const newClusterKey = applyBrand<FuzzyIndexKey>(this.canonicalize(input));

        if (this.clusterOrder.length >= this.options.maxIndexSize) {
            this.evictOldest();
        }

        bandKeys.forEach((bandKey) => {
            this.lshIndex.set(bandKey, newClusterKey);
        });
        this.clusterBandKeys.set(newClusterKey, bandKeys);
        this.clusterOrder.push(newClusterKey);

        return newClusterKey;
    }

    /** Looks up an input without inserting. Returns the existing cluster key or `undefined`. */
    public findKey(input: string): FuzzyIndexKey | undefined {
        if (!input) {
            return undefined;
        }
        const signature = this.computeSignature(input);
        const bandKeys = this.computeBandKeys(signature);
        return this.findExistingMatch(bandKeys);
    }

    /** Removes a cluster from the index. Returns `true` if a cluster was actually removed. */
    public deleteKey(clusterKey: FuzzyIndexKey): boolean {
        return this.removeCluster(clusterKey);
    }

    /** Removes every cluster from the index. */
    public destroy(): void {
        const evicted = [...this.clusterOrder];
        this.lshIndex.clear();
        this.clusterBandKeys.clear();
        this.clusterOrder.length = 0;
        evicted.forEach((key) => this.options.onEvict?.(key));
    }

    /** Computes the MinHash signature of an input as a fixed-length array of u32 values. */
    protected computeSignature(input: string): Uint32Array {
        const baseHashes = this.shingleStrategy(input).map(hashShingle);
        return Uint32Array.from(
            this.hashSeeds.map(
                ([
                    seedA,
                    seedB,
                ]) =>
                    baseHashes.reduce((min, baseHash) => {
                        const permuted = (Math.imul(seedA, baseHash) + seedB) >>> 0;
                        return permuted < min ? permuted : min;
                    }, initialSignatureValue),
            ),
        );
    }

    /** Splits a MinHash signature into LSH band keys used for O(1) lookup of similar clusters. */
    protected computeBandKeys(signature: Uint32Array): ReadonlyArray<string> {
        return createArray(this.options.bandCount, (bandIndex) => {
            const start = bandIndex * this.options.rowsPerBand;
            const folded = createArray(
                this.options.rowsPerBand,
                (offset) => signature[start + offset] ?? 0,
            ).reduce((acc, value) => Math.imul(acc ^ value, fnvPrime) >>> 0, bandIndex);
            return [
                bandIndex,
                folded.toString(36),
            ].join(':');
        });
    }

    /** Returns the cluster key of the first band whose key already exists in the LSH index. */
    protected findExistingMatch(bandKeys: ReadonlyArray<string>): FuzzyIndexKey | undefined {
        return bandKeys
            .map((bandKey) => this.lshIndex.get(bandKey))
            .find((value) => value != undefined);
    }

    /** Removes a cluster's band-key entries, drops it from `clusterOrder`, and fires `onEvict`. */
    protected removeCluster(clusterKey: FuzzyIndexKey): boolean {
        const bandKeys = this.clusterBandKeys.get(clusterKey);
        if (!bandKeys) {
            return false;
        }
        bandKeys.forEach((bandKey) => {
            if (this.lshIndex.get(bandKey) === clusterKey) {
                this.lshIndex.delete(bandKey);
            }
        });
        this.clusterBandKeys.delete(clusterKey);
        const orderIndex = this.clusterOrder.indexOf(clusterKey);
        if (orderIndex >= 0) {
            this.clusterOrder.splice(orderIndex, 1);
        }
        this.options.onEvict?.(clusterKey);
        return true;
    }

    /** Removes the oldest cluster (FIFO). Called when capacity overflows. */
    protected evictOldest(): void {
        const evictKey = this.clusterOrder[0];
        if (evictKey != undefined) {
            this.removeCluster(evictKey);
        }
    }
}
