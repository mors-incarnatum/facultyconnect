function isDuplicateKey(err, field) {
    if (!err || err.code !== 11000) {
        return false;
    }
    if (err.keyPattern) {
        return Object.keys(err.keyPattern).length === 1 && Boolean(err.keyPattern[field]);
    }
    return typeof err.message === 'string' && err.message.indexOf('index: ' + field + '_1 ') !== -1;
}

module.exports = { isDuplicateKey: isDuplicateKey };
