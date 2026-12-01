const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '.env') });

const express = require('express');
const session = require('express-session');
const routes = require('./routes/routes.js');
const db = require('./models/db.js');
const seed = require('./models/seed.js');
const RateLimit = require('./models/RateLimitModel.js');
const sessionStoreConfig = require('./models/sessionStore.js');
const { declineExpiredAppointments } = require('./models/appointmentExpiry.js');
const schedulePublication = require('./models/schedulePublication.js');
const httpErrors = require('./utils/httpErrors.js');
const credentials = require('./utils/credentials.js');

const app = express();
const configuredPort = Number(process.env.PORT);
const port = Number.isInteger(configuredPort) && configuredPort >= 1 && configuredPort <= 65535
    ? configuredPort
    : 5000;

app.use(express.urlencoded({ extended: true, limit: '64kb' }));
app.use(express.json({ limit: '64kb', strict: true }));

function configureTrustProxy() {
    const rawHops = process.env.TRUST_PROXY_HOPS;
    if (rawHops === undefined || rawHops === '') {
        app.set('trust proxy', false);
        return;
    }
    const hops = Number(rawHops);
    if (!Number.isInteger(hops) || hops < 1 || hops > 3) {
        throw new Error('TRUST_PROXY_HOPS must be an integer from 1 to 3.');
    }
    app.set('trust proxy', hops);
}

function configureSession(secret, store) {
    const sessionMiddleware = session({
        name: 'fc.sid',
        secret: secret,
        store: store,
        resave: false,
        saveUninitialized: false,
        rolling: true,
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            secure: 'auto',
            maxAge: sessionStoreConfig.IDLE_TIMEOUT_MS,
            path: '/'
        }
    });
    app.use(function (req, res, next) {
        try {
            sessionMiddleware(req, res, function (err) {
                if (!err) return next();
                const storeError = err && typeof err === 'object' ? err : new Error('Session store operation failed.');
                storeError.sessionStoreFailure = true;
                next(storeError);
            });
        } catch (err) {
            const storeError = err && typeof err === 'object' ? err : new Error('Session store operation failed.');
            storeError.sessionStoreFailure = true;
            next(storeError);
        }
    });
    app.use('/api', routes);
    app.use('/api', function (req, res) {
        res.status(404).send({ ok: false, error: 'Route not found.' });
    });
    app.use(function (err, req, res, next) {
        if (res.headersSent) return next(err);
        if (err && err.type === 'entity.too.large') {
            return res.status(413).send({ ok: false, error: 'Request body is too large.' });
        }
        return httpErrors.respondError(res, err, 'The request could not be completed.');
    });
}

async function main() {
    try {
        const secret = process.env.SESSION_SECRET;
        if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) {
            throw new Error('SESSION_SECRET must be configured with at least 32 bytes.');
        }
        configureTrustProxy();

        await db.connect();
        await db.ensureIndexes(RateLimit);
        await credentials.initialize();
        await seed.seedIfEmpty();
        await declineExpiredAppointments();
        await schedulePublication.reconcilePendingPublications();

        const store = sessionStoreConfig.createSessionStore();
        await store.collectionP;
        configureSession(secret, store);

        // Consultation start times have minute precision; each sweep completes before scheduling another.
        const scheduleExpiry = function () {
            const delay = 60000 - (Date.now() % 60000);
            setTimeout(async function () {
                try {
                    await declineExpiredAppointments();
                } catch (err) {
                    console.error('Unable to expire pending consultations.');
                } finally {
                    scheduleExpiry();
                }
            }, delay).unref();
        };
        scheduleExpiry();

        const server = app.listen(port, function () {
            console.log('app listening at port ' + port);
        });
        server.on('error', function () {
            console.error('Server failed to start.');
            process.exit(1);
        });
    } catch (err) {
        if (err && typeof err.message === 'string'
            && /^(SESSION_SECRET|TRUST_PROXY_HOPS) /.test(err.message)) {
            console.error(err.message);
        } else {
            console.error('Application startup failed; check server configuration and database availability.');
        }
        process.exit(1);
    }
}

main();
