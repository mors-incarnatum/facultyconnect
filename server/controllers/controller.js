const db = require('../config/db.js');
const User = require('../models/UserModel.js');
const credentials = require('../utils/credentials.js');
const sessionAuth = require('../middleware/sessionAuth.js');
const { clearSessionCookie } = require('../config/sessionStore.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');

const GENERIC_LOGIN_ERROR = { ok: false, error: 'Invalid email address or password.' };

function canVerifyPassword(supportedRole, user, password) {
    if (!supportedRole) {
        return false;
    }
    if (!user || !user.passwordHash) {
        return false;
    }
    return credentials.isPasswordWithinLimit(password);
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
            const user = await db.findOne(User, { email: email }, sessionAuth.AUTH_CREDENTIAL_PROJECTION);
            const supportedRole = Boolean(user && ['student', 'faculty'].includes(user.role));
            let passwordMatches = false;
            if (canVerifyPassword(supportedRole, user, password)) {
                passwordMatches = await credentials.comparePassword(password, user.passwordHash);
            }

            if (!passwordMatches || !supportedRole) {
                return res.status(401).send(GENERIC_LOGIN_ERROR);
            }

            await sessionAuth.startAuthenticatedSession(req, user._id, user.passwordHash);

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
    ], async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            if (req.session && req.session.actorId) {
                await sessionAuth.destroySession(req);
            }
            clearSessionCookie(req, res);
            return res.send({ ok: true, authenticated: false });
        } catch (err) {
            return res.status(503).send({ ok: false, error: 'Unable to sign out right now. Retry the request.' });
        }
    })
};

module.exports = controller;
