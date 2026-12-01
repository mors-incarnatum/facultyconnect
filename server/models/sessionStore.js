const mongoose = require('mongoose');
const MongoStore = require('connect-mongo');

const COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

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
    COOKIE_MAX_AGE_MS: COOKIE_MAX_AGE_MS,
    createSessionStore: createSessionStore
};
