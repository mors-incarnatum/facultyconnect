const db = require('../models/db.js');
const User = require('../models/UserModel.js');
const credentials = require('../utils/credentials.js');
const sessionAuth = require('../models/sessionAuth.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');

const LOGIN_PROJECTION = 'id role name email pronouns avatar +passwordHash +isSeedAccount';
const GENERIC_LOGIN_ERROR = { ok: false, error: 'Invalid email address or password.' };

function regenerateSession(req) {
    return new Promise(function (resolve, reject) {
        req.session.regenerate(function (err) {
            if (err) {
                err.sessionStoreFailure = true;
                return reject(err);
            }
            resolve();
        });
    });
}

function saveSession(req) {
    return new Promise(function (resolve, reject) {
        req.session.save(function (err) {
            if (err) {
                err.sessionStoreFailure = true;
                return reject(err);
            }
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

    /* reports the current session and its request-verification token */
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
            user: req.actor,
            csrfToken: req.session.csrfToken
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
            const isSeedAccount = Boolean(user && user.isSeedAccount);
            const supportedRole = Boolean(user && ['student', 'faculty'].includes(user.role));
            const deniedSeedLogin = isSeedAccount && process.env.NODE_ENV === 'production';
            const passwordMatches = supportedRole && user.passwordHash && !deniedSeedLogin
                && credentials.isPasswordWithinLimit(password)
                ? await credentials.comparePassword(password, user.passwordHash)
                : await credentials.compareUnknownAccount(password);

            if (!passwordMatches || !supportedRole || deniedSeedLogin) {
                return res.status(401).send(GENERIC_LOGIN_ERROR);
            }

            await regenerateSession(req);
            req.session.actorId = String(user._id);
            req.session.issuedAt = Date.now();
            req.session.csrfToken = sessionAuth.newCsrfToken();
            await saveSession(req);

            return res.send({
                ok: true,
                authenticated: true,
                user: sessionAuth.safeUser(user),
                csrfToken: req.session.csrfToken
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to sign in right now.');
        }
    }),

    /* revokes only an active session and clears its browser cookie */
    postLogout: validation.withValidation([
        validation.validateBody([], [], {})
    ], function (req, res) {
        res.set('Cache-Control', 'no-store');
        if (req.session && req.session.actorId && !sessionAuth.hasValidCsrf(req)) {
            return res.status(403).send({
                ok: false,
                code: 'CSRF_INVALID',
                error: 'Request verification failed. Refresh and try again.'
            });
        }
        if (!req.session || !req.session.actorId) {
            sessionAuth.clearSessionCookie(req, res);
            return res.send({ ok: true, authenticated: false });
        }

        req.session.destroy(function (err) {
            if (err) {
                return res.status(503).send({ ok: false, error: 'Unable to sign out right now. Retry the request.' });
            }
            sessionAuth.clearSessionCookie(req, res);
            return res.send({ ok: true, authenticated: false });
        });
    })
};

module.exports = controller;
