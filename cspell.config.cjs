const {baseConfig} = require('@virmator/spellcheck/configs/cspell.config.base.cjs');

module.exports = {
    ...baseConfig,
    ignorePaths: [
        ...baseConfig.ignorePaths,
    ],
    words: [
        ...baseConfig.words,
        'aple',
        'banan',
        'fnv',
        'jaccard',
        'lsh',
        'minhash',
        'shingle',
        'shingles',
        'shingling',
    ],
};
