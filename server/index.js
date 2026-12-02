const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '.env') });

const express = require('express');
const session = require('express-session');
const routes = require('./routes/routes.js');
const db = require('./config/db.js');
const seed = require('./data/seed.js');
const sessionStoreConfig = require('./config/sessionStore.js');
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
    app.use('/api', session({
        name: 'fc.sid',
        secret: secret,
        store: store,
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production' ? true : 'auto',
            maxAge: sessionStoreConfig.COOKIE_MAX_AGE_MS,
            path: '/'
        }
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

async function main() {
    try {
        const secret = process.env.SESSION_SECRET || 'facultyconnect-dev-session-secret-change-me';
        if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
            console.warn('Warning: SESSION_SECRET is not set; using fallback session secret.');
        }
        configureTrustProxy();

        await db.connect();
        await seed.seedIfEmpty();
        await declineExpiredAppointments();

        const store = sessionStoreConfig.createSessionStore();
        await store.collectionP;
        configureStaticClient();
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
        console.error('Application startup failed; check server configuration and database availability.');
        process.exitCode = 1;
    }
}

main();
