function isDuplicateKey(err, field) {
    if (!err || err.code !== 11000) {
        return false;
    }
    if (err.keyPattern) {
        return Object.keys(err.keyPattern).length === 1 && Boolean(err.keyPattern[field]);
    }
    return typeof err.message === 'string' && err.message.indexOf('index: ' + field + '_1 ') !== -1;
}

function isDuplicateKeyOnFields(err, fields) {
    if (!err || err.code !== 11000 || !Array.isArray(fields) || fields.length === 0) {
        return false;
    }
    if (err.keyPattern) {
        var keys = Object.keys(err.keyPattern);
        if (keys.length !== fields.length) {
            return false;
        }
        for (var i = 0; i < fields.length; i++) {
            if (!err.keyPattern[fields[i]]) {
                return false;
            }
        }
        return true;
    }
    var indexName = 'index: ' + fields.map(function (f) { return f + '_1'; }).join('_') + ' ';
    return typeof err.message === 'string' && err.message.indexOf(indexName) !== -1;
}

module.exports = {
    isDuplicateKey: isDuplicateKey,
    isDuplicateKeyOnFields: isDuplicateKeyOnFields
};
