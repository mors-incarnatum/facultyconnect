const mongoose = require('mongoose');

function isDatabaseUnavailable(err) {
    return mongoose.connection.readyState !== 1 || Boolean(err && isDatabaseUnavailableError(err));
}

function isDatabaseUnavailableError(err) {
    const databaseErrorNames = [
        'MongoNetworkError',
        'MongoServerSelectionError',
        'MongoNotConnectedError',
        'MongooseServerSelectionError'
    ];
    const connectionErrorCodes = ['ECONNREFUSED', 'ETIMEDOUT'];

    return Boolean(
        err.sessionStoreFailure
        || databaseErrorNames.includes(err.name)
        || connectionErrorCodes.includes(err.code)
    );
}

function isInvalidRequestError(err) {
    return Boolean(err && (
        err.name === 'ValidationError'
        || err.name === 'CastError'
        || err.status === 400
        || err.type === 'entity.parse.failed'
    ));
}

function isDuplicateKeyError(err) {
    return Boolean(err && err.code === 11000);
}

function respondError(res, err, fallback) {
    if (isInvalidRequestError(err)) {
        return res.status(400).send({ ok: false, error: 'Submitted data is invalid.' });
    }
    if (isDuplicateKeyError(err)) {
        return res.status(409).send({ ok: false, error: 'The requested change conflicts with existing data.' });
    }
    if (isDatabaseUnavailable(err)) {
        return res.status(503).send({ ok: false, error: 'The service is temporarily unavailable.' });
    }
    return res.status(500).send({ ok: false, error: fallback || 'The request could not be completed.' });
}

module.exports = {
    isDatabaseUnavailable: isDatabaseUnavailable,
    respondError: respondError
};
