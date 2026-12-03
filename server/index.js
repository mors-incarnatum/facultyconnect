const fs = require('fs');
const path = require('path');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '.env') });

const express = require('express');
const session = require('express-session');
const routes = require('./routes/routes.js');
const db = require('./config/db.js');
const seed = require('./data/seed.js');
const sessionStoreConfig = require('./config/sessionStore.js');
const sessionAuth = require('./middleware/sessionAuth.js');
const { declineExpiredAppointments } = require('./services/appointmentService.js');
const httpErrors = require('./utils/httpErrors.js');

const app = express();
const clientDistDir = path.resolve(__dirname, '..', 'client', 'dist');
const clientDistIndex = path.join(clientDistDir, 'index.html');
const configuredPort = Number(process.env.PORT);
const port = Number.isInteger(configuredPort) && configuredPort >= 1 && configuredPort <= 65535
    ? configuredPort
    : 5000;

app.use(express.urlencoded({ extended: true, limit: '64kb' }));
app.use(express.json({ limit: '64kb', strict: true }));

function configureTrustProxy() {
    const rawHops = process.env.TRUST_PROXY_HOPS;
    const hops = Number(rawHops);
    if (rawHops !== undefined && rawHops !== '' && Number.isInteger(hops) && hops >= 1) {
        app.set('trust proxy', hops);
        return;
    }
    app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
}

function configureStaticClient() {
    if (!fs.existsSync(clientDistIndex)) {
        return;
    }
    app.use(express.static(clientDistDir, { index: 'index.html' }));
    app.use(function (req, res, next) {
        if (req.method !== 'GET' || req.path === '/api' || req.path.startsWith('/api/') || path.extname(req.path)) {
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
        if (res.headersSent) return next(err);
        if (err && err.type === 'entity.too.large') {
            return res.status(413).send({ ok: false, error: 'Request body is too large.' });
        }
        return httpErrors.respondError(res, err, 'The request could not be completed.');
    });
}

function resolveSessionSecret() {
    const configured = process.env.SESSION_SECRET;
    if (process.env.NODE_ENV === 'production' && (!configured || Buffer.byteLength(configured.trim(), 'utf8') < 32)) {
        const err = new Error();
        err.code = 'INVALID_SESSION_SECRET';
        throw err;
    }
    return configured || randomBytes(32).toString('hex');
}

async function sweepExpiredAppointments() {
    try {
        await declineExpiredAppointments();
    } catch (err) {
        console.error('Unable to expire pending consultations.');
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
        configureTrustProxy();

        startupStep = 'MongoDB connection';
        databaseStarted = true;
        await db.connect();
        startupStep = 'sample data initialization';
        await seed.seedIfEmpty();

        startupStep = 'session store initialization';
        const store = sessionStoreConfig.createSessionStore();
        await store.collectionP;
        startupStep = 'HTTP configuration';
        configureStaticClient();
        configureSession(secret, store);

        startupStep = 'HTTP server startup';
        const server = app.listen(port);
        await once(server, 'listening');
        console.log('app listening at port ' + port);
        void sweepExpiredAppointments();
    } catch (err) {
        // Error messages can contain credentials or database data; log only safe identifiers.
        const errorName = typeof err?.name === 'string' && /^[A-Za-z][A-Za-z0-9]{0,79}$/.test(err.name)
            ? err.name : 'Error';
        const safeCode = (typeof err?.code === 'number' && Number.isSafeInteger(err.code))
            || (typeof err?.code === 'string' && /^[A-Z][A-Z0-9_]{0,39}$/.test(err.code));
        const errorCode = safeCode ? ` (code ${err.code})` : '';
        console.error(`Application startup failed during ${startupStep}: ${errorName}${errorCode}.`);
        process.exitCode = 1;
        if (databaseStarted) {
            try {
                await db.disconnect();
            } catch (disconnectError) {
                console.error('Unable to close the database connection after startup failure.');
            }
        }
    }
}

main();
