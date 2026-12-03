function isDuplicateKeyError(err) {
    return Boolean(err && err.code === 11000);
}

function hasFields(fields) {
    return Array.isArray(fields) && fields.length > 0;
}

function isDuplicateKey(err, field) {
    if (!isDuplicateKeyError(err)) {
        return false;
    }
    if (err.keyPattern) {
        return Object.keys(err.keyPattern).length === 1 && Boolean(err.keyPattern[field]);
    }
    return typeof err.message === 'string' && err.message.indexOf('index: ' + field + '_1 ') !== -1;
}

function isDuplicateKeyOnFields(err, fields) {
    if (!isDuplicateKeyError(err) || !hasFields(fields)) {
        return false;
    }
    if (!err.keyPattern) {
        var indexName = 'index: ' + fields.map(function (f) { return f + '_1'; }).join('_') + ' ';
        return typeof err.message === 'string' && err.message.indexOf(indexName) !== -1;
    }

    var keys = Object.keys(err.keyPattern);
    return keys.length === fields.length && keys.every(function (key) {
        return fields.indexOf(key) !== -1;
    });
}

module.exports = {
    isDuplicateKey: isDuplicateKey,
    isDuplicateKeyError: isDuplicateKeyError,
    isDuplicateKeyOnFields: isDuplicateKeyOnFields
};
