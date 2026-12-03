const mongoose = require('mongoose');
const MongoStore = require('connect-mongo');

const COOKIE_NAME = 'fc.sid';
const COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

function sessionCookieOptions(req) {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' || (req
            ? req.secure
            : 'auto'),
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
        console.error('Session store emitted an operational error.');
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
