const fs = require('fs');
const path = require('path');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '.env') });

const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const routes = require('./routes/routes.js');
const db = require('./config/db.js');
const seed = require('./data/seed.js');
const sessionStoreConfig = require('./config/sessionStore.js');
const sessionAuth = require('./middleware/sessionAuth.js');
const { declineExpiredAppointments } = require('./services/appointmentService.js');
const httpErrors = require('./utils/httpErrors.js');
const { renderConsolePage } = require('./utils/consolePage.js');
const { ACTIVITY_PATH, getActivityAccess, recordServerActivity, streamActivity, trackHttpRequest } = require('./utils/backendActivity.js');

const app = express();
const clientDistDir = path.resolve(__dirname, '..', 'client', 'dist');
const clientDistIndex = path.join(clientDistDir, 'index.html');
const port = resolvePort(process.env.PORT);
const localServer = process.argv.includes('--local');

app.set('loopback only', localServer);
app.use(trackHttpRequest);
app.use(express.urlencoded({ extended: true, limit: '64kb' }));
app.use(express.json({ limit: '64kb', strict: true }));

function resolvePort(rawPort) {
    const configuredPort = Number(rawPort);
    if (isValidPort(configuredPort)) {
        return configuredPort;
    }
    return 5000;
}

function isValidPort(port) {
    if (!Number.isInteger(port)) {
        return false;
    }
    if (port < 1) {
        return false;
    }
    return port <= 65535;
}

function resolveTrustProxy(rawHops, nodeEnv) {
    const hops = Number(rawHops);
    if (Number.isInteger(hops) && hops >= 1) {
        return hops;
    }
    if (nodeEnv === 'production') {
        return 1;
    }
    return false;
}

function shouldServeClientApp(req) {
    if (req.method !== 'GET') {
        return false;
    }
    const requestPath = req.path;
    if (requestPath === '/api' || requestPath.startsWith('/api/')) {
        return false;
    }
    return path.extname(requestPath) === '';
}

function sendConsolePage(req, res, clientDistExists) {
    const html = renderConsolePage({
        nodeVersion: process.version,
        nodeEnv: process.env.NODE_ENV || 'development',
        timezone: process.env.TZ || 'System default',
        uptimeSeconds: process.uptime(),
        dbReadyState: mongoose.connection.readyState,
        clientDistExists: clientDistExists,
        activityAccess: getActivityAccess(req),
        generatedAt: new Date().toISOString()
    });
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.type('html').send(html);
}

function configureStaticClient() {
    const clientDistExists = fs.existsSync(clientDistIndex);
    app.get(ACTIVITY_PATH, streamActivity);
    app.get('/console', function (req, res) {
        return sendConsolePage(req, res, clientDistExists);
    });
    if (!clientDistExists) {
        app.get('/', function (req, res) {
            return sendConsolePage(req, res, false);
        });
        return;
    }
    app.use(express.static(clientDistDir, { index: 'index.html' }));
    app.use(function (req, res, next) {
        if (!shouldServeClientApp(req)) {
            return next();
        }
        return res.sendFile(clientDistIndex);
    });
}

function configureSession(secret, store) {
    sessionAuth.configureCredentialStamp(secret);
    app.use('/api', session({
        name: sessionStoreConfig.COOKIE_NAME,
        secret: secret,
        store: store,
        resave: false,
        saveUninitialized: false,
        cookie: Object.assign(sessionStoreConfig.sessionCookieOptions(), {
            maxAge: sessionStoreConfig.COOKIE_MAX_AGE_MS
        })
    }));

    app.use('/api', routes);
    app.use('/api', function (req, res) {
        res.status(404).send({ ok: false, error: 'Route not found.' });
    });
    app.use(function (req, res) {
        res.status(404).send('Not found.');
    });
    app.use(function (err, req, res, next) {
        if (res.headersSent) {
            return next(err);
        }
        if (err && err.type === 'entity.too.large') {
            return res.status(413).send({ ok: false, error: 'Request body is too large.' });
        }
        return httpErrors.respondError(res, err, 'The request could not be completed.');
    });
}

function resolveSessionSecret() {
    const configured = process.env.SESSION_SECRET;
    if (isInvalidProductionSessionSecret(configured)) {
        const err = new Error();
        err.code = 'INVALID_SESSION_SECRET';
        throw err;
    }
    return configured || randomBytes(32).toString('hex');
}

function isInvalidProductionSessionSecret(secret) {
    return process.env.NODE_ENV === 'production' && !isStrongSessionSecret(secret);
}

function isStrongSessionSecret(secret) {
    return Boolean(secret) && Buffer.byteLength(secret.trim(), 'utf8') >= 32;
}

function getStartupErrorName(err) {
    const name = err?.name;
    if (typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,79}$/.test(name)) {
        return name;
    }
    return 'Error';
}

function listenForRequests() {
    if (localServer) {
        return app.listen(port, '127.0.0.1');
    }
    return app.listen(port);
}

function formatStartupErrorCode(err) {
    const code = err?.code;
    if (Number.isSafeInteger(code)) {
        return ` (code ${code})`;
    }
    if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,39}$/.test(code)) {
        return ` (code ${code})`;
    }
    return '';
}

async function sweepExpiredAppointments() {
    try {
        await declineExpiredAppointments();
        recordServerActivity('Scheduled consultation expiry sweep', 'completed');
    } catch (err) {
        recordServerActivity('Scheduled consultation expiry sweep', 'failed');
    } finally {
        // Consultation start times have minute precision. Finish before scheduling the next sweep.
        const delay = 60000 - (Date.now() % 60000);
        setTimeout(sweepExpiredAppointments, delay).unref();
    }
}

async function main() {
    let startupStep = 'server configuration';
    let databaseStarted = false;
    try {
        const secret = resolveSessionSecret();
        app.set('trust proxy', resolveTrustProxy(process.env.TRUST_PROXY_HOPS, process.env.NODE_ENV));

        startupStep = 'MongoDB connection';
        databaseStarted = true;
        await db.connect();
        recordServerActivity('MongoDB connection', 'connected');
        mongoose.connection.on('disconnected', function () {
            recordServerActivity('MongoDB connection', 'disconnected');
        });
        mongoose.connection.on('reconnected', function () {
            recordServerActivity('MongoDB connection', 'reconnected');
        });
        startupStep = 'sample data initialization';
        await seed.seedIfEmpty();
        recordServerActivity('Sample data initialization', 'completed');

        startupStep = 'session store initialization';
        const store = sessionStoreConfig.createSessionStore();
        await store.collectionP;
        startupStep = 'HTTP configuration';
        configureStaticClient();
        configureSession(secret, store);

        startupStep = 'HTTP server startup';
        const server = listenForRequests();
        await once(server, 'listening');
        recordServerActivity('HTTP server', 'listening', `Port ${port}`);
        void sweepExpiredAppointments();
    } catch (err) {
        // Error messages can contain credentials or database data; log only safe identifiers.
        const errorName = getStartupErrorName(err);
        const errorCode = formatStartupErrorCode(err);
        recordServerActivity('Application startup', 'failed', `${errorName}${errorCode} during ${startupStep}`);
        process.exitCode = 1;
        if (databaseStarted) {
            try {
                await db.disconnect();
            } catch (disconnectError) {
                recordServerActivity('MongoDB shutdown after startup failure', 'failed');
            }
        }
    }
}

main();
