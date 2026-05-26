import {assert} from '@augment-vir/assert';
import {applyBrand, createArray} from '@augment-vir/common';
import {describe, it} from '@augment-vir/test';
import {FuzzyIndex, type FuzzyIndexKey} from './fuzzy-index.js';

describe(FuzzyIndex.name, () => {
    it('returns the same key for identical inputs', () => {
        const index = new FuzzyIndex();
        const first = index.insert('Database query failed: id abc123 not found');
        const second = index.insert('Database query failed: id abc123 not found');
        assert.strictEquals(second, first);
        assert.strictEquals(index.clusterOrder.size, 1);
    });

    it('groups inputs that differ only in embedded identifiers', () => {
        const index = new FuzzyIndex();
        const original = index.insert(
            'Database query failed: id 7a3f9b2c1e4d8f0a not found in patient_referrals',
        );
        const variant = index.insert(
            'Database query failed: id 88b14c2f9a0e3d71 not found in patient_referrals',
        );
        assert.strictEquals(variant, original);
        assert.strictEquals(index.clusterOrder.size, 1);
    });

    it('returns distinct keys for unrelated inputs', () => {
        const index = new FuzzyIndex();
        const networkError = index.insert(
            'Network request to https://api.example.com/users timed out after 30s',
        );
        const parseError = index.insert(
            'SyntaxError: Unexpected token < in JSON at position 0 while parsing response body',
        );
        assert.notStrictEquals(parseError, networkError);
        assert.strictEquals(index.clusterOrder.size, 2);
    });

    it('returns an empty key for empty input and does not record it', () => {
        const index = new FuzzyIndex();
        assert.strictEquals(index.insert(''), applyBrand<FuzzyIndexKey>(''));
        assert.strictEquals(index.clusterOrder.size, 0);
    });

    it('uses the first-seen input as the canonical cluster key', () => {
        const index = new FuzzyIndex();
        const canonical = index.insert('Failed to load resource alpha beta gamma');
        const followUp = index.insert('Failed to load resource alpha beta delta');
        assert.strictEquals(followUp, canonical);
        assert.strictEquals(canonical.startsWith('Failed to load resource'), true);
    });

    it('peek does not insert', () => {
        const index = new FuzzyIndex();
        assert.strictEquals(index.findKey('a never-seen input string'), undefined);
        assert.strictEquals(index.clusterOrder.size, 0 satisfies number as number);
        const resolved = index.insert('a never-seen input string');
        assert.strictEquals(index.findKey('a never-seen input string'), resolved);
        assert.strictEquals(index.clusterOrder.size, 1);
    });

    it('delete removes a cluster and reports whether one existed', () => {
        const index = new FuzzyIndex();
        const clusterKey = index.insert('some unique error pattern alpha beta');
        assert.strictEquals(index.deleteKey(clusterKey), true);
        assert.strictEquals(index.clusterOrder.size, 0);
        assert.strictEquals(index.deleteKey(clusterKey), false);
    });

    it('clear removes every cluster', () => {
        const index = new FuzzyIndex();
        index.insert('first');
        index.insert('second unrelated message gamma delta');
        index.insert('third totally different content xyz');
        assert.strictEquals(index.clusterOrder.size, 3 satisfies number as number);
        index.destroy();
        assert.strictEquals(index.clusterOrder.size, 0);
    });

    it('fires onEvict when overflowing capacity', () => {
        const evicted: FuzzyIndexKey[] = [];
        const index = new FuzzyIndex({
            maxIndexSize: 3,
            onEvict: (clusterKey) => evicted.push(clusterKey),
        });
        const firstKey = index.insert('alpha sierra romeo papa quebec');
        index.insert('bravo tango whiskey kilo lima mike');
        index.insert('charlie delta echo foxtrot golf hotel');
        index.insert('india juliet november oscar zulu yankee');
        assert.deepEquals(evicted, [firstKey]);
        assert.strictEquals(index.clusterOrder.size, 3);
    });

    it('fires onEvict on explicit delete', () => {
        const evicted: FuzzyIndexKey[] = [];
        const index = new FuzzyIndex({
            onEvict: (clusterKey) => evicted.push(clusterKey),
        });
        const clusterKey = index.insert('explicit-delete test pattern alpha');
        index.deleteKey(clusterKey);
        assert.deepEquals(evicted, [clusterKey]);
    });

    it('fires onEvict for every cluster cleared by clear()', () => {
        const evicted: FuzzyIndexKey[] = [];
        const index = new FuzzyIndex({
            onEvict: (clusterKey) => evicted.push(clusterKey),
        });
        index.insert('alpha unique pattern one');
        index.insert('beta unrelated content gamma delta epsilon zeta');
        index.destroy();
        assert.isLengthExactly(evicted, 2);
    });

    it('uses a custom clusterKeyFor to derive cluster keys', () => {
        const index = new FuzzyIndex({
            clusterKeyFor: (input) => `cluster::${input.slice(0, 10)}`,
        });
        const resolved = index.insert('Database query failed: id abc not found');
        assert.strictEquals(resolved, applyBrand<FuzzyIndexKey>('cluster::Database q'));
    });

    it('uses a custom shingle function (word shingles)', () => {
        const wordShingle = (input: string): ReadonlyArray<string> => {
            const words = input.split(/\s+/u).filter((word) => word.length > 0);
            return words.length < 2
                ? words
                : createArray(words.length - 1, (start) =>
                      [
                          words[start],
                          words[start + 1],
                      ].join(' '),
                  );
        };
        const index = new FuzzyIndex({
            shingle: wordShingle,
        });
        const first = index.insert('connection refused on port 5432 host db-primary-1');
        const second = index.insert('connection refused on port 5432 host db-primary-2');
        assert.strictEquals(second, first);
    });

    it('different seeds produce different internal band keys but same equivalence', () => {
        const indexA = new FuzzyIndex({
            seed: 1,
        });
        const indexB = new FuzzyIndex({
            seed: 99_999,
        });
        const inputOne = 'sample message with identifier abc';
        const inputTwo = 'sample message with identifier def';
        assert.strictEquals(indexA.insert(inputTwo), indexA.insert(inputOne));
        assert.strictEquals(indexB.insert(inputTwo), indexB.insert(inputOne));
    });

    it('independent indices do not share state', () => {
        const indexA = new FuzzyIndex();
        const indexB = new FuzzyIndex();
        indexA.insert('shared looking input alpha beta gamma');
        assert.strictEquals(indexA.clusterOrder.size, 1);
        assert.strictEquals(indexB.clusterOrder.size, 0);
        assert.strictEquals(indexB.findKey('shared looking input alpha beta gamma'), undefined);
    });

    it('handles inputs shorter than the default shingle size', () => {
        const index = new FuzzyIndex();
        const firstKey = index.insert('abc');
        assert.strictEquals(index.findKey('abc'), firstKey);
        assert.strictEquals(index.clusterOrder.size, 1 satisfies number as number);

        const otherKey = index.insert('xy');
        assert.notStrictEquals(otherKey, firstKey);
        assert.strictEquals(index.clusterOrder.size, 2);
    });

    it('returns an empty-signature key when the shingle strategy yields no shingles', () => {
        const index = new FuzzyIndex({
            shingle: () => [],
        });
        const firstKey = index.insert('alpha bravo charlie');
        const secondKey = index.insert('totally different content xyz');
        assert.strictEquals(secondKey, firstKey);
        assert.strictEquals(index.clusterOrder.size, 1);
    });

    it('throws on invalid options', () => {
        assert.throws(
            () =>
                new FuzzyIndex({
                    bandCount: 0,
                }),
        );
        assert.throws(
            () =>
                new FuzzyIndex({
                    maxInputLength: -1,
                }),
        );
        assert.throws(
            () =>
                new FuzzyIndex({
                    shingleSize: 1.5,
                }),
        );
    });
});
