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

function serializeSessionWithExpiry(sessionData, expires) {
    const serializedSession = Object.assign({}, sessionData);
    serializedSession.cookie = Object.assign({}, sessionData.cookie || {});
    serializedSession.cookie.expires = expires.toISOString();
    return JSON.stringify(serializedSession);
}

function createSessionStore() {
    const store = MongoStore.create({
        clientPromise: Promise.resolve(mongoose.connection.getClient()),
        dbName: mongoose.connection.name,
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
                expires: { $gt: new Date() }
            });
            if (!record) return null;
            const sessionData = typeof record.session === 'string'
                ? JSON.parse(record.session)
                : record.session;
            if (!sessionData || typeof sessionData !== 'object') return null;
            sessionData.cookie = sessionData.cookie || {};
            sessionData.cookie.expires = record.expires.toISOString();
            return sessionData;
        });
    };

    store.set = function (sid, sessionData, callback) {
        const now = new Date();
        const idleExpiry = sessionData.cookie && sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(now.getTime() + IDLE_TIMEOUT_MS);
        const issuedAt = Number(sessionData.issuedAt);
        const absoluteExpiry = Number.isFinite(issuedAt)
            ? new Date(issuedAt + ABSOLUTE_TIMEOUT_MS)
            : new Date(now.getTime() + IDLE_TIMEOUT_MS);
        const expires = new Date(Math.min(idleExpiry.getTime(), absoluteExpiry.getTime()));
        // Persist a bounded cookie expiry without changing the live express-session Cookie instance.
        const serialized = serializeSessionWithExpiry(sessionData, expires);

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
        const idleExpiry = sessionData.cookie && sessionData.cookie.expires
            ? new Date(sessionData.cookie.expires)
            : new Date(now.getTime() + IDLE_TIMEOUT_MS);
        const issuedAt = Number(sessionData.issuedAt);
        const absoluteExpiry = Number.isFinite(issuedAt)
            ? new Date(issuedAt + ABSOLUTE_TIMEOUT_MS)
            : new Date(now.getTime());
        const expires = new Date(Math.min(idleExpiry.getTime(), absoluteExpiry.getTime()));
        // Preserve the Date instance on the live Cookie object used for the response header.
        const serialized = serializeSessionWithExpiry(sessionData, expires);
        runStoreOperation(store, callback, async function (collection) {
            const result = await collection.updateOne(
                {
                    _id: sid,
                    revoked: { $ne: true },
                    expires: { $gt: now }
                },
                { $set: { expires: expires, session: serialized } }
            );
            if (result.matchedCount) store.emit('touch', sid, sessionData);
        });
    };

    store.destroy = function (sid, callback) {
        runStoreOperation(store, callback, async function (collection) {
            // Revoke only persisted sessions; regenerating a fresh unsaved ID must not create a tombstone.
            const result = await collection.updateOne(
                { _id: sid, session: { $exists: true } },
                {
                    $set: {
                        revoked: true,
                        expires: new Date(Date.now() + ABSOLUTE_TIMEOUT_MS)
                    },
                    $unset: { session: '', lastModified: '' }
                },
            );
            if (result.matchedCount) store.emit('destroy', sid);
        });
    };

    return store;
}

module.exports = {
    IDLE_TIMEOUT_MS: IDLE_TIMEOUT_MS,
    ABSOLUTE_TIMEOUT_MS: ABSOLUTE_TIMEOUT_MS,
    createSessionStore: createSessionStore
};
