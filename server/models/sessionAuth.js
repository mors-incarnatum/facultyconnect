const crypto = require('node:crypto');
const db = require('./db.js');
const User = require('./UserModel.js');
const sessionStore = require('./sessionStore.js');

const USER_PROJECTION = 'id role name email pronouns avatar';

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

function requestHasExpiredSession(req) {
    if (!req.session) return true;
    const now = Date.now();
    const issuedAt = Number(req.session.issuedAt);
    const cookieExpiry = req.session.cookie && req.session.cookie.expires
        ? new Date(req.session.cookie.expires).getTime()
        : NaN;
    return !Number.isFinite(issuedAt)
        || now - issuedAt >= sessionStore.ABSOLUTE_TIMEOUT_MS
        || !Number.isFinite(cookieExpiry)
        || cookieExpiry <= now;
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
        const cookieHeader = req.headers && req.headers.cookie;
        req.sessionWasInvalid = typeof cookieHeader === 'string'
            && cookieHeader.split(';').some(function (part) {
                return part.trim().startsWith('fc.sid=');
            });
        return null;
    }
    if (requestHasExpiredSession(req)) {
        req.sessionWasInvalid = true;
        await destroySession(req);
        return null;
    }

    const user = await db.findOne(
        User,
        { _id: req.session.actorId },
        USER_PROJECTION + ' +isSeedAccount'
    );
    if (!user || !user.id || !['student', 'faculty'].includes(user.role)) {
        req.sessionWasInvalid = true;
        await destroySession(req);
        return null;
    }
    req.sessionActorIsSeed = user.isSeedAccount === true;
    if (req.sessionActorIsSeed && process.env.NODE_ENV === 'production') {
        req.sessionWasInvalid = true;
        await destroySession(req);
        return null;
    }
    return safeUser(user);
}

function optionalAuth(req, res, next) {
    loadCurrentActor(req).then(function (actor) {
        req.actor = actor;
        if (!actor && req.sessionWasInvalid) clearSessionCookie(req, res);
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
                if (req.sessionWasInvalid) clearSessionCookie(req, res);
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

function safeTokenMatch(expected, received) {
    if (typeof expected !== 'string' || typeof received !== 'string') return false;
    const expectedBytes = Buffer.from(expected);
    const receivedBytes = Buffer.from(received);
    return expectedBytes.length > 0
        && expectedBytes.length === receivedBytes.length
        && crypto.timingSafeEqual(expectedBytes, receivedBytes);
}

function clearSessionCookie(req, res) {
    res.clearCookie('fc.sid', {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: Boolean(req.secure)
    });
}

function requireCsrf(req, res, next) {
    const supplied = req.get('X-CSRF-Token');
    if (!hasValidCsrf(req, supplied)) {
        return res.status(403).send({
            ok: false,
            code: 'CSRF_INVALID',
            error: 'Request verification failed. Refresh and try again.'
        });
    }
    next();
}

function hasValidCsrf(req, supplied) {
    const token = supplied === undefined ? req.get('X-CSRF-Token') : supplied;
    return Boolean(req.session && safeTokenMatch(req.session.csrfToken, token));
}

function normalizeOrigin(value) {
    if (typeof value !== 'string') return '';
    try {
        const parsed = new URL(value);
        if (!['http:', 'https:'].includes(parsed.protocol)
            || parsed.username
            || parsed.password
            || parsed.pathname !== '/'
            || parsed.search
            || parsed.hash) {
            return '';
        }
        return parsed.origin;
    } catch (err) {
        return '';
    }
}

function hasTrustedOrigin(req) {
    const origin = normalizeOrigin(req.get('Origin'));
    if (!origin) return false;

    const configured = normalizeOrigin(process.env.APP_ORIGIN || '');
    if (configured && origin === configured) return true;

    const host = req.get('host');
    const requestOrigin = typeof host === 'string' && host
        ? normalizeOrigin(req.protocol + '://' + host)
        : '';
    if (requestOrigin && origin === requestOrigin) return true;

    if (process.env.NODE_ENV !== 'production'
        && (origin === 'http://localhost:3000' || origin === 'http://127.0.0.1:3000')) {
        return true;
    }
    return false;
}

function requireTrustedJsonOrigin(req, res, next) {
    const contentType = (req.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json' || !hasTrustedOrigin(req)) {
        return res.status(403).send({ ok: false, error: 'A trusted same-origin JSON request is required.' });
    }
    next();
}

function newCsrfToken() {
    return crypto.randomBytes(32).toString('base64url');
}

module.exports = {
    safeUser: safeUser,
    loadCurrentActor: loadCurrentActor,
    optionalAuth: optionalAuth,
    requireAuth: requireAuth,
    requireCsrf: requireCsrf,
    hasValidCsrf: hasValidCsrf,
    requireTrustedJsonOrigin: requireTrustedJsonOrigin,
    requestHasExpiredSession: requestHasExpiredSession,
    destroySession: destroySession,
    clearSessionCookie: clearSessionCookie,
    newCsrfToken: newCsrfToken
};
