const db = require('../config/db.js');
const User = require('../models/UserModel.js');
const projections = require('../utils/projections.js');

function safeUser(user) {
    const result = {};
    ['id', 'role', 'name', 'email', 'pronouns', 'avatar'].forEach(function (key) {
        if (user[key] !== undefined) result[key] = user[key];
    });
    return result;
}

function sendUnavailable(res) {
    return res.status(503).send({ ok: false, error: 'Authentication is temporarily unavailable.' });
}

function destroySession(req) {
    return new Promise(function (resolve, reject) {
        if (!req.session) return resolve();
        req.session.destroy(function (err) {
            if (err) return reject(err);
            resolve();
        });
    });
}

async function loadCurrentActor(req) {
    if (!req.session || !req.session.actorId) {
        return null;
    }

    const user = await db.findOne(User, { _id: req.session.actorId }, projections.AUTH_USER_PROJECTION);
    if (!user || !user.id || !['student', 'faculty'].includes(user.role)) {
        await destroySession(req);
        return null;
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
    safeUser: safeUser,
    loadCurrentActor: loadCurrentActor,
    optionalAuth: optionalAuth,
    requireAuth: requireAuth,
    destroySession: destroySession
};
