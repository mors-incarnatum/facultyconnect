const mongoose = require('mongoose');
const MongoStore = require('connect-mongo');
const { recordServerActivity } = require('../utils/backendActivity.js');

const COOKIE_NAME = 'fc.sid';
const COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

function sessionCookieOptions(req) {
    let secureOption = 'auto';
    if (process.env.NODE_ENV === 'production') {
        secureOption = true;
    } else if (req) {
        secureOption = req.secure;
    }
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: secureOption,
        path: '/'
    };
}

function clearSessionCookie(req, res) {
    res.clearCookie(COOKIE_NAME, sessionCookieOptions(req));
}

function createSessionStore() {
    const store = MongoStore.create({
        clientPromise: Promise.resolve(mongoose.connection.getClient()),
        dbName: mongoose.connection.name,
        ttl: Math.floor(COOKIE_MAX_AGE_MS / 1000),
        autoRemove: 'native',
        collectionName: 'sessions'
    });

    store.on('error', function () {
        recordServerActivity('Session store', 'failed');
    });

    return store;
}

module.exports = {
    COOKIE_NAME: COOKIE_NAME,
    COOKIE_MAX_AGE_MS: COOKIE_MAX_AGE_MS,
    sessionCookieOptions: sessionCookieOptions,
    clearSessionCookie: clearSessionCookie,
    createSessionStore: createSessionStore
};
