const mongoose = require('mongoose');
const MongoStore = require('connect-mongo');

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const ABSOLUTE_TIMEOUT_MS = 8 * 60 * 60 * 1000;

function reportStoreError(callback, err) {
    console.error('Session store operation failed.');
    callback(err);
}

function runStoreOperation(store, callback, operation) {
    const done = typeof callback === 'function' ? callback : function () {};
    store.collectionP
        .then(operation)
        .then(function (result) {
            done(null, result);
        }, function (err) {
            reportStoreError(done, err);
        });
}

function createSessionStore() {
    const store = MongoStore.create({
        clientPromise: Promise.resolve(mongoose.connection.getClient()),
        ttl: Math.floor(IDLE_TIMEOUT_MS / 1000),
        autoRemove: 'native',
        collectionName: 'sessions',
        touchAfter: 0
    });

    store.on('error', function () {
        console.error('Session store emitted an operational error.');
    });

    store.get = function (sid, callback) {
        runStoreOperation(store, callback, async function (collection) {
            const record = await collection.findOne({
                _id: sid,
                revoked: { $ne: true },
                $or: [
                    { expires: { $exists: false } },
                    { expires: { $gt: new Date() } }
                ]
            });
            if (!record) return null;
            return typeof record.session === 'string'
                ? JSON.parse(record.session)
                : record.session;
        });
    };

    store.set = function (sid, sessionData, callback) {
        const expires = sessionData.cookie && sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(Date.now() + IDLE_TIMEOUT_MS);
        const serialized = JSON.stringify(sessionData);

        runStoreOperation(store, callback, async function (collection) {
            const result = await collection.updateOne(
                { _id: sid, revoked: { $ne: true } },
                { $set: { session: serialized, expires: expires } },
                { upsert: true }
            );
            store.emit(result.upsertedCount ? 'create' : 'update', sid);
            store.emit('set', sid);
        });
    };

    store.touch = function (sid, sessionData, callback) {
        const now = new Date();
        const expires = sessionData.cookie && sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(now.getTime() + IDLE_TIMEOUT_MS);
        runStoreOperation(store, callback, async function (collection) {
            const result = await collection.updateOne(
                {
                    _id: sid,
                    revoked: { $ne: true },
                    $or: [
                        { expires: { $exists: false } },
                        { expires: { $gt: now } }
                    ]
                },
                { $set: { expires: expires } }
            );
            if (result.matchedCount) store.emit('touch', sid, sessionData);
        });
    };

    store.destroy = function (sid, callback) {
        runStoreOperation(store, callback, async function (collection) {
            // Keep the tombstone through the absolute session lifetime; old issuedAt values remain invalid afterward.
            await collection.updateOne(
                { _id: sid },
                {
                    $set: {
                        revoked: true,
                        expires: new Date(Date.now() + ABSOLUTE_TIMEOUT_MS)
                    },
                    $unset: { session: '', lastModified: '' }
                },
                { upsert: true }
            );
            store.emit('destroy', sid);
        });
    };

    return store;
}

module.exports = {
    IDLE_TIMEOUT_MS: IDLE_TIMEOUT_MS,
    ABSOLUTE_TIMEOUT_MS: ABSOLUTE_TIMEOUT_MS,
    createSessionStore: createSessionStore
};
