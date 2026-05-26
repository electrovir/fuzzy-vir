import {assert} from '@augment-vir/assert';
import {describe, it, itCases} from '@augment-vir/test';
import {fuzzySearch} from './fuzzy-search.js';

describe(fuzzySearch.name, () => {
    const fruits = [
        'banana',
        'grape',
        'apple',
        'orange',
        'pineapple',
    ];

    const toString = (item: string) => item;

    itCases(fuzzySearch<string>, [
        {
            it: 'finds an exact match first',
            inputs: [
                'apple',
                fruits,
                {
                    itemToString: toString,
                },
            ],
            expect: [
                'apple',
                'pineapple',
            ],
        },
        {
            it: 'does not match unrelated long queries against a long list',
            inputs: [
                'quantum mechanical entanglement spectroscopy reference manual',
                [
                    'banana bread recipe',
                    'cast iron skillet care',
                    'compost bin maintenance',
                    'container gardening basics',
                    'drip irrigation tutorial',
                    'electric guitar tuning',
                    'french press coffee guide',
                    'guitar string replacement',
                    'home network troubleshooting',
                    'hydroponic herb growing',
                    'leather wallet stitching',
                    'mountain bike chain repair',
                    'pasta dough hydration',
                    'pizza oven temperature',
                    'pour over coffee technique',
                    'raised bed soil mix',
                    'router firmware update',
                    'sourdough starter feeding',
                    'tomato pruning techniques',
                ],
                {
                    itemToString: toString,
                },
            ],
            expect: [],
        },
        {
            it: 'is case insensitive',
            inputs: [
                'ApPlE',
                fruits,
                {
                    itemToString: toString,
                },
            ],
            expect: [
                'apple',
                'pineapple',
            ],
        },
        {
            it: 'returns empty array for no match',
            inputs: [
                'zzzzz',
                fruits,
                {
                    itemToString: toString,
                },
            ],
            expect: [],
        },
        {
            it: 'returns empty array for empty query',
            inputs: [
                '',
                fruits,
                {
                    itemToString: toString,
                },
            ],
            expect: [],
        },
        {
            it: 'returns empty array for whitespace-only query',
            inputs: [
                '   ',
                fruits,
                {
                    itemToString: toString,
                },
            ],
            expect: [],
        },
        {
            it: 'returns empty array for punctuation-only query',
            inputs: [
                '!!!',
                fruits,
                {
                    itemToString: toString,
                },
            ],
            expect: [],
        },
        {
            it: 'returns empty array for empty options',
            inputs: [
                'apple',
                [],
                {
                    itemToString: toString,
                },
            ],
            expect: [],
        },
        {
            it: 'finds fuzzy matches with a typo',
            inputs: [
                'banan',
                fruits,
                {
                    itemToString: toString,
                },
            ],
            expect: [
                'banana',
            ],
        },
        {
            it: 'strips punctuation from query and options',
            inputs: [
                "it's",
                [
                    "it's",
                    'its',
                    'other',
                ],
                {
                    itemToString: toString,
                },
            ],
            expect: [
                "it's",
                'its',
            ],
        },
        {
            it: 'accepts a higher threshold to match looser inputs',
            inputs: [
                'aple',
                fruits,
                {
                    itemToString: toString,
                    threshold: 0.5,
                },
            ],
            expect: [
                'apple',
                'grape',
                'pineapple',
            ],
        },
    ]);

    const janeSmith = {
        firstName: 'Jane',
        lastName: 'Smith',
    };
    const johnDoe = {
        firstName: 'John',
        lastName: 'Doe',
    };
    const janetJones = {
        firstName: 'Janet',
        lastName: 'Jones',
    };
    const people = [
        janeSmith,
        johnDoe,
        janetJones,
    ];

    const personToString = (person: {firstName: string; lastName: string}) => {
        return [
            person.firstName,
            person.lastName,
        ].join(' ');
    };

    itCases(fuzzySearch<(typeof people)[0]>, [
        {
            it: 'matches on first name from an object',
            inputs: [
                'Jane',
                people,
                {
                    itemToString: personToString,
                },
            ],
            expect: [
                janeSmith,
                janetJones,
            ],
        },
        {
            it: 'matches on last name from an object',
            inputs: [
                'Doe',
                people,
                {
                    itemToString: personToString,
                },
            ],
            expect: [
                johnDoe,
            ],
        },
        {
            it: 'matches on full name from an object',
            inputs: [
                'John Doe',
                people,
                {
                    itemToString: personToString,
                },
            ],
            expect: [
                johnDoe,
            ],
        },
        {
            it: 'returns empty for no object match',
            inputs: [
                'zzzzz',
                people,
                {
                    itemToString: personToString,
                },
            ],
            expect: [],
        },
    ]);

    it('ranks exact matches higher', () => {
        const results = fuzzySearch('apple', fruits, {
            itemToString: toString,
        });

        assert.isLengthAtLeast(results, 2);
        assert.strictEquals(results[0], 'apple');
        assert.strictEquals(results[1], 'pineapple');
    });

    it('works without any options for string items via the default stringify', () => {
        const results = fuzzySearch('apple', fruits);

        assert.isLengthAtLeast(results, 1);
        assert.isIn('apple', results);
    });
});
