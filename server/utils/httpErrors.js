const mongoose = require('mongoose');

function isDatabaseUnavailable(err) {
    return mongoose.connection.readyState !== 1 || Boolean(err && (
        err.sessionStoreFailure
        || err.name === 'MongoNetworkError'
        || err.name === 'MongoServerSelectionError'
        || err.name === 'MongoNotConnectedError'
        || err.name === 'MongooseServerSelectionError'
        || err.code === 'ECONNREFUSED'
        || err.code === 'ETIMEDOUT'
    ));
}

function respondError(res, err, fallback) {
    if (err && (err.name === 'ValidationError' || err.name === 'CastError' || err.status === 400 || err.type === 'entity.parse.failed')) {
        return res.status(400).send({ ok: false, error: 'Submitted data is invalid.' });
    }
    if (err && err.code === 11000) {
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
