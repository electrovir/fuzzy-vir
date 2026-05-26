import {check} from '@augment-vir/assert';
import {filterMap, stringify, type PartialWithUndefined} from '@augment-vir/common';
import Fuse, {type IFuseOptions} from 'fuse.js';

function stripPunctuation(input: string) {
    return input.replaceAll(/[^\w\s]/g, '');
}

/**
 * Item to string callback for {@link FuzzySearchOptions}.
 *
 * @category Internal
 */
export type ItemToString<Item> = (this: void, item: Item) => string;

/**
 * Options for {@link fuzzySearch}.
 *
 * @category Internal
 */
export type FuzzySearchOptions<Item> = IFuseOptions<string> &
    PartialWithUndefined<{
        /**
         * At what point does the match algorithm give up. 0 = exact match, 1 = match anything.
         *
         * @default 0.1
         */
        threshold: number;
        itemToString: ItemToString<Item>;
    }>;

/**
 * A simple fuzzy search over an array of items by converting each item to a string and removing
 * punctuation. Uses Fuse.js with a threshold of 0.1 (0 = exact match, 1 = match anything), so only
 * close matches are returned. If `searchQuery` is empty after stripping punctuation and trimming
 * whitespace, an empty array is returned.
 *
 * @category Main
 */
export function fuzzySearch<Item>(
    searchQuery: string,
    items: ReadonlyArray<Item>,
    options?: FuzzySearchOptions<Item> | undefined,
): Item[] {
    const cleanSearch = stripPunctuation(searchQuery).trim();

    if (!cleanSearch) {
        return [];
    }

    const stringOptions = items.map((entry) =>
        stripPunctuation((options?.itemToString || stringify)(entry)),
    );

    const fuse = new Fuse(stringOptions, {
        threshold: 0.1,
        ...options,
    });

    return filterMap(
        fuse.search(cleanSearch),
        (result) => {
            return items[result.refIndex];
        },
        check.isTruthy,
    );
}
