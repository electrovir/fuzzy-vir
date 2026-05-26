import {FuzzyIndex} from '../index.js';

/** A per-cluster counter that lives alongside the index. */
const occurrenceCounts = new Map<string, number>();

const index = new FuzzyIndex({
    /** Cap memory at 1,000 distinct clusters; older clusters are evicted FIFO. */
    maxIndexSize: 1000,
    /**
     * Keep the sidecar Map in sync with the index. Without this, entries for evicted clusters would
     * stay in `occurrenceCounts` forever, since Maps hold strong references to their keys.
     */
    onEvict(clusterKey) {
        occurrenceCounts.delete(clusterKey);
    },
});

function recordOccurrence(message: string): number {
    const key = index.insert(message);
    const next = (occurrenceCounts.get(key) ?? 0) + 1;
    occurrenceCounts.set(key, next);
    return next;
}

/** A near-duplicate (different id, same shape) collapses onto the same cluster. */
recordOccurrence('Database query failed: id abc123 not found'); // returns 1
recordOccurrence('Database query failed: id 9f0e3d not found'); // returns 2

/** A genuinely different message gets its own cluster. */
recordOccurrence('Network request timed out after 30s'); // returns 1

/** Look up without inserting; returns the existing canonical cluster key or `undefined`. */
const existing = index.findKey('Database query failed: id xyz not found');
console.info(existing); // canonical key of the "Database query failed" cluster
