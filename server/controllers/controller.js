const db = require('../config/db.js');
const User = require('../models/UserModel.js');
const credentials = require('../utils/credentials.js');
const sessionAuth = require('../middleware/sessionAuth.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');

const LOGIN_PROJECTION = 'id role name email pronouns avatar +passwordHash';
const GENERIC_LOGIN_ERROR = { ok: false, error: 'Invalid email address or password.' };

function regenerateSession(req) {
    return new Promise(function (resolve, reject) {
        req.session.regenerate(function (err) {
            if (err) return reject(err);
            resolve();
        });
    });
}

function saveSession(req) {
    return new Promise(function (resolve, reject) {
        req.session.save(function (err) {
            if (err) return reject(err);
            resolve();
        });
    });
}

const controller = {
    /* sends a compact successful response for the favicon request */
    getFavicon: function (req, res) {
        res.status(204).end();
    },

    /* returns only the signed-in user's own public account summary */
    getUserById: validation.withValidation([
        validation.validateIdParam,
        validation.validateQuery([], [], {})
    ], function (req, res) {
        if (!req.actor || req.params.id !== req.actor.id) {
            return res.status(403).send({ ok: false, error: 'This account cannot access that resource.' });
        }
        return res.set('Cache-Control', 'no-store').send({ ok: true, user: req.actor });
    }),

    /* reports the current authenticated session */
    getSession: validation.withValidation([
        validation.validateQuery([], [], {}),
        sessionAuth.optionalAuth
    ], function (req, res) {
        res.set('Cache-Control', 'no-store');
        if (!req.actor) {
            return res.send({ ok: true, authenticated: false });
        }
        return res.send({
            ok: true,
            authenticated: true,
            user: req.actor
        });
    }),

    /* verifies credentials and starts a fresh authenticated session */
    postLogin: validation.withValidation([
        validation.validateBody(['email', 'password'], ['email', 'password'], { email: 254, password: 1024 }, validation.loginCheck)
    ], async function (req, res) {
        res.set('Cache-Control', 'no-store');
        const body = req.body || {};
        const email = body.email.trim().toLowerCase();
        const password = body.password;

        try {
            const user = await db.findOne(User, { email: email }, LOGIN_PROJECTION);
            const supportedRole = Boolean(user && ['student', 'faculty'].includes(user.role));
            const passwordMatches = supportedRole && user.passwordHash
                && credentials.isPasswordWithinLimit(password)
                ? await credentials.comparePassword(password, user.passwordHash)
                : false;

            if (!passwordMatches || !supportedRole) {
                return res.status(401).send(GENERIC_LOGIN_ERROR);
            }

            await regenerateSession(req);
            req.session.actorId = String(user._id);
            await saveSession(req);

            return res.send({
                ok: true,
                authenticated: true,
                user: sessionAuth.safeUser(user)
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to sign in right now.');
        }
    }),

    /* destroys the active server session and clears the session cookie */
    postLogout: validation.withValidation([
        validation.validateBody([], [], {})
    ], function (req, res) {
        res.set('Cache-Control', 'no-store');
        if (!req.session || !req.session.actorId) {
            res.clearCookie('fc.sid', { path: '/' });
            return res.send({ ok: true, authenticated: false });
        }

        req.session.destroy(function (err) {
            if (err) {
                return res.status(503).send({ ok: false, error: 'Unable to sign out right now. Retry the request.' });
            }
            res.clearCookie('fc.sid', { path: '/' });
            return res.send({ ok: true, authenticated: false });
        });
    })
};

module.exports = controller;
