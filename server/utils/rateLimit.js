const crypto = require('node:crypto');
const db = require('../models/db.js');
const RateLimit = require('../models/RateLimitModel.js');

function boundedSetting(name, fallback, minimum, maximum) {
    const raw = process.env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= minimum && value <= maximum
        ? value
        : fallback;
}

const policies = Object.freeze({
    login: Object.freeze({
        windowMs: boundedSetting('AUTH_LOGIN_WINDOW_MS', 15 * 60 * 1000, 60 * 1000, 60 * 60 * 1000),
        ipLimit: boundedSetting('AUTH_LOGIN_IP_LIMIT', 20, 3, 100),
        emailLimit: boundedSetting('AUTH_LOGIN_EMAIL_LIMIT', 10, 3, 50)
    }),
    register: Object.freeze({
        windowMs: boundedSetting('AUTH_REGISTER_WINDOW_MS', 60 * 60 * 1000, 60 * 1000, 24 * 60 * 60 * 1000),
        ipLimit: boundedSetting('AUTH_REGISTER_IP_LIMIT', 10, 3, 50),
        emailLimit: boundedSetting('AUTH_REGISTER_EMAIL_LIMIT', 5, 2, 20)
    }),
    emailAvailability: Object.freeze({
        windowMs: boundedSetting('AUTH_EMAIL_CHECK_WINDOW_MS', 15 * 60 * 1000, 60 * 1000, 60 * 60 * 1000),
        ipLimit: boundedSetting('AUTH_EMAIL_CHECK_IP_LIMIT', 60, 5, 200),
        emailLimit: boundedSetting('AUTH_EMAIL_CHECK_EMAIL_LIMIT', 10, 2, 100)
    })
});

function hashKey(scope, kind, value) {
    const secret = process.env.SESSION_SECRET;
    if (typeof secret !== 'string' || !secret) {
        throw new Error('Rate-limit key configuration is unavailable.');
    }
    return crypto.createHmac('sha256', secret)
        .update(scope + '\0' + kind + '\0' + value, 'utf8')
        .digest('hex');
}

function getEmail(req) {
    const source = req.method === 'GET' ? req.query : req.body;
    const email = source && source.email;
    return typeof email === 'string' && email.length <= 254
        ? email.trim().toLowerCase()
        : null;
}

function getClientIp(req) {
    if (typeof req.ip === 'string' && req.ip) return req.ip;
    if (req.socket && typeof req.socket.remoteAddress === 'string') return req.socket.remoteAddress;
    return 'unknown';
}

function retryAfterSeconds(counter, windowMs, now) {
    const started = counter.windowStartedAt instanceof Date
        ? counter.windowStartedAt.getTime()
        : new Date(counter.windowStartedAt).getTime();
    const remaining = Math.ceil((started + windowMs - now) / 1000);
    return Number.isFinite(remaining) ? Math.max(1, remaining) : 1;
}

function sendRateLimited(res, counter, windowMs) {
    const retryAfter = retryAfterSeconds(counter, windowMs, Date.now());
    res.set('Cache-Control', 'no-store');
    res.set('Retry-After', String(retryAfter));
    return res.status(429).send({
        ok: false,
        error: 'Too many requests. Please retry later.',
        retryAfterSeconds: retryAfter
    });
}

function createRateLimiter(policyName) {
    const policy = policies[policyName];
    if (!policy) throw new Error('Unknown authentication rate-limit policy.');

    return async function rateLimitRequest(req, res, next) {
        const now = new Date();
        const keys = [
            { kind: 'ip', value: getClientIp(req), maximum: policy.ipLimit }
        ];
        const email = getEmail(req);
        if (email) keys.push({ kind: 'email', value: email, maximum: policy.emailLimit });

        try {
            for (const key of keys) {
                const counter = await db.consumeFixedWindow(
                    RateLimit,
                    hashKey(policyName, key.kind, key.value),
                    policy.windowMs,
                    key.maximum,
                    now
                );
                if (!counter.consumed) {
                    return sendRateLimited(res, counter, policy.windowMs);
                }
            }
            next();
        } catch (err) {
            res.set('Cache-Control', 'no-store');
            return res.status(503).send({
                ok: false,
                error: 'The service is temporarily unavailable. Please retry later.'
            });
        }
    };
}

module.exports = {
    createRateLimiter: createRateLimiter
};
