const { createHmac, timingSafeEqual } = require('node:crypto');
const db = require('../config/db.js');
const User = require('../models/UserModel.js');
const projections = require('../utils/projections.js');

const AUTH_CREDENTIAL_PROJECTION = projections.AUTH_USER_PROJECTION + ' +passwordHash';
let stampKey;

function configureCredentialStamp(secret) {
    stampKey = createHmac('sha256', secret).update('facultyconnect/session-credential-v1').digest();
}

function credentialStamp(actorId, passwordHash) {
    return createHmac('sha256', stampKey).update(actorId).update('\0').update(passwordHash).digest();
}

async function startAuthenticatedSession(req, userId, passwordHash) {
    const actorId = String(userId);
    const stamp = credentialStamp(actorId, passwordHash).toString('hex');
    await new Promise(function (resolve, reject) {
        req.session.regenerate(function (err) {
            if (err) {
                return reject(err);
            }
            resolve();
        });
    });
    req.session.actorId = actorId;
    req.session.credentialStamp = stamp;

    try {
        await new Promise(function (resolve, reject) {
            req.session.save(function (err) {
                if (err) {
                    return reject(err);
                }
                resolve();
            });
        });
    } catch (err) {
        // Prevent express-session from sending the new ID after a failed save.
        req.session = null;
        throw err;
    }
}

function safeUser(user) {
    const result = {};
    ['id', 'role', 'name', 'email', 'pronouns', 'avatar'].forEach(function (key) {
        if (user[key] !== undefined) {
            result[key] = user[key];
        }
    });
    return result;
}

function sendUnavailable(res) {
    return res.status(503).send({ ok: false, error: 'Authentication is temporarily unavailable.' });
}

function destroySession(req) {
    return new Promise(function (resolve, reject) {
        if (!req.session) {
            return resolve();
        }
        req.session.destroy(function (err) {
            if (err) {
                return reject(err);
            }
            resolve();
        });
    });
}

function hasValidStoredStamp(stamp) {
    return typeof stamp === 'string' && /^[a-f0-9]{64}$/.test(stamp);
}

function isValidActor(user, actorId, storedStamp) {
    return Boolean(user && user.id && user.passwordHash && ['student', 'faculty'].includes(user.role)
        && timingSafeEqual(Buffer.from(storedStamp, 'hex'), credentialStamp(actorId, user.passwordHash)));
}

async function rejectCurrentActor(req) {
    await destroySession(req);
    return null;
}

async function loadCurrentActor(req) {
    if (!req.session || !req.session.actorId) {
        return null;
    }

    const { actorId, credentialStamp: storedStamp } = req.session;
    if (!hasValidStoredStamp(storedStamp)) {
        return rejectCurrentActor(req);
    }

    const user = await db.findOne(User, { _id: actorId }, AUTH_CREDENTIAL_PROJECTION);
    if (!isValidActor(user, actorId, storedStamp)) {
        return rejectCurrentActor(req);
    }

    return safeUser(user);
}

function optionalAuth(req, res, next) {
    loadCurrentActor(req).then(function (actor) {
        req.actor = actor;
        next();
    }).catch(function () {
        sendUnavailable(res);
    });
}

function requireAuth(role) {
    return function (req, res, next) {
        res.set('Cache-Control', 'no-store');
        loadCurrentActor(req).then(function (actor) {
            if (!actor) {
                return res.status(401).send({ ok: false, error: 'Authentication required.' });
            }
            if (role && actor.role !== role) {
                return res.status(403).send({ ok: false, error: 'This account cannot access that resource.' });
            }
            req.actor = actor;
            next();
        }).catch(function () {
            sendUnavailable(res);
        });
    };
}

module.exports = {
    AUTH_CREDENTIAL_PROJECTION: AUTH_CREDENTIAL_PROJECTION,
    configureCredentialStamp: configureCredentialStamp,
    startAuthenticatedSession: startAuthenticatedSession,
    safeUser: safeUser,
    loadCurrentActor: loadCurrentActor,
    optionalAuth: optionalAuth,
    requireAuth: requireAuth,
    destroySession: destroySession
};
