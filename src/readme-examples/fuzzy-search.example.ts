import {fuzzySearch} from '../index.js';

const fruits = [
    'banana',
    'grape',
    'apple',
    'orange',
    'pineapple',
];

/** Exact and near matches are returned, ranked by similarity. */
fuzzySearch('apple', fruits); // ['apple', 'pineapple']

/** Typos still match within the default 0.1 threshold. */
fuzzySearch('banan', fruits); // ['banana']

/** Pass `itemToString` to search over objects by a derived string. */
const people = [
    {
        firstName: 'Jane',
        lastName: 'Smith',
    },
    {
        firstName: 'John',
        lastName: 'Doe',
    },
    {
        firstName: 'Janet',
        lastName: 'Jones',
    },
];
fuzzySearch('Jane', people, {
    itemToString: (person) =>
        [
            person.firstName,
            person.lastName,
        ].join(' '),
}); // [{firstName: 'Jane', ...}, {firstName: 'Janet', ...}]

/** Loosen the threshold to allow more distant matches. Other Fuse.js options pass through too. */
fuzzySearch('aple', fruits, {
    threshold: 0.5,
}); // ['apple', 'grape', 'pineapple']
