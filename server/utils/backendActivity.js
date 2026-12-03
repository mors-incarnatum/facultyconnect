const { createHash, timingSafeEqual } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const ACTIVITY_PATH = '/api/console/activity';
const HISTORY_LIMIT = 100;
const CONNECTION_LIMIT = 10;
const HEARTBEAT_MS = 15000;
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const FORWARDED_HEADERS = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto'];
const AUTH_ACTIONS = new Map([
    ['/api/login', 'Login'],
    ['/api/register', 'Registration']
]);

const entries = [];
const streams = new Set();

function publish(activity) {
    const line = JSON.stringify({ time: new Date().toISOString(), ...activity });
    if (activity.outcome === 'failed') {
        console.error(line);
    } else {
        console.log(line);
    }
    entries.push(line);
    if (entries.length > HISTORY_LIMIT) {
        entries.shift();
    }
    for (const stream of streams) {
        writeToStream(stream, line + '\n');
    }
}

function recordServerActivity(event, outcome, detail) {
    publish({ type: 'server', event, outcome, detail });
}

function getRouteLabel(req, isApiRequest) {
    const route = req.route?.path;
    if (typeof route === 'string') {
        // The console feed route is registered on the root app, not the API router.
        if (isApiRequest && route !== ACTIVITY_PATH) {
            return '/api' + route;
        }
        return route;
    }
    if (isApiRequest) {
        return '/api/*';
    }
    return 'Static or unmatched path';
}

function trackHttpRequest(req, res, next) {
    const started = performance.now();
    const isApiRequest = /^\/api(?:\/|$)/i.test(req.path);
    res.once('close', function () {
        let status = null;
        let outcome = 'aborted';
        if (res.headersSent) {
            status = res.statusCode;
        }
        if (res.writableFinished) {
            outcome = 'completed';
        } else if (res.locals.activityStream) {
            outcome = 'disconnected';
        }
        const route = getRouteLabel(req, isApiRequest);
        let action;
        if (req.method === 'POST') {
            action = AUTH_ACTIONS.get(route);
        }
        publish({
            type: 'http',
            method: req.method,
            route,
            action,
            status,
            outcome,
            durationMs: Math.round(performance.now() - started)
        });
    });
    next();
}

function getOperatorToken() {
    const token = process.env.BACKEND_LOG_TOKEN;
    if (typeof token === 'string' && /^[A-Za-z0-9._~+\/=-]{32,}$/.test(token)) {
        return token;
    }
    return null;
}

function allowsLocalConsole(req) {
    if (req.app.enabled('loopback only')) {
        return true;
    }
    return process.env.NODE_ENV !== 'production';
}

function isLocalConsoleRequest(req) {
    if (!allowsLocalConsole(req)) {
        return false;
    }
    if (!LOOPBACK_ADDRESSES.has(req.socket.remoteAddress)) {
        return false;
    }
    if (!LOOPBACK_HOST.test(req.get('host') || '')) {
        return false;
    }
    return !FORWARDED_HEADERS.some(header => req.get(header) !== undefined);
}

function getActivityAccess(req) {
    if (isLocalConsoleRequest(req)) {
        return 'local';
    }
    if (req.secure && getOperatorToken()) {
        return 'token';
    }
    return 'disabled';
}

function hasValidOperatorToken(req) {
    const authorization = req.get('authorization') || '';
    if (!authorization.startsWith('Bearer ')) {
        return false;
    }
    const token = getOperatorToken();
    if (!token) {
        return false;
    }
    const supplied = createHash('sha256').update(authorization.slice(7)).digest();
    const expected = createHash('sha256').update(token).digest();
    return timingSafeEqual(supplied, expected);
}

function writeToStream(res, chunk) {
    if (res.destroyed) {
        return;
    }
    // Bound the write queue if a viewer stops consuming the feed.
    if (res.writableNeedDrain) {
        res.destroy();
        return;
    }
    res.write(chunk);
}

function streamActivity(req, res) {
    res.set({ 'Cache-Control': 'private, no-store, no-transform', 'X-Content-Type-Options': 'nosniff' });
    const access = getActivityAccess(req);
    if (access === 'disabled') {
        return res.status(403).json({ ok: false, error: 'The activity feed is unavailable.' });
    }
    if (access === 'token' && !hasValidOperatorToken(req)) {
        res.set('WWW-Authenticate', 'Bearer');
        return res.status(401).json({ ok: false, error: 'An operator token is required.' });
    }
    if (req.method === 'HEAD') {
        return res.status(200).end();
    }
    if (streams.size >= CONNECTION_LIMIT) {
        return res.status(503).json({ ok: false, error: 'The activity feed has reached its connection limit.' });
    }

    res.locals.activityStream = true;
    res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    streams.add(res);
    const heartbeat = setInterval(function () {
        writeToStream(res, '\n');
    }, HEARTBEAT_MS);
    res.once('close', function () {
        streams.delete(res);
        clearInterval(heartbeat);
    });
    writeToStream(res, entries.join('\n') + '\n');
}

module.exports = { ACTIVITY_PATH, HISTORY_LIMIT, getActivityAccess, recordServerActivity, streamActivity, trackHttpRequest };
