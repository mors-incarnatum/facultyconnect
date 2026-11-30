// import module path and dotenv to load environment configuration
const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '.env') });

// import module express
const express = require('express');

// import module cors
const cors = require('cors');

// import module routes from ./routes/routes.js
const routes = require('./routes/routes.js');

// import module db from ./models/db.js
const db = require('./models/db.js');

// import module seed from ./models/seed.js
const seed = require('./models/seed.js');

// import module declineExpiredAppointments from ./models/appointmentExpiry.js
const { declineExpiredAppointments } = require('./models/appointmentExpiry.js');
const facultyController = require('./controllers/facultyController.js');

const app = express();
const port = Number(process.env.PORT) || 5000;
const apiPrefix = process.env.API_PREFIX || '/api';

// configure allowed CORS origins from environment settings
const rawCorsOrigin = (process.env.CORS_ORIGIN || '').trim();
let corsOptions;
if (!rawCorsOrigin || rawCorsOrigin === '*') {
    corsOptions = undefined;
} else {
    const allowedOrigins = rawCorsOrigin.split(',').map(function (entry) {
        return entry.trim();
    }).filter(Boolean);
    if (allowedOrigins.indexOf('http://localhost:3000') !== -1 && allowedOrigins.indexOf('http://127.0.0.1:3000') === -1) {
        allowedOrigins.push('http://127.0.0.1:3000');
    }
    corsOptions = { origin: allowedOrigins };
}

// enable cross-origin requests from the React frontend
app.use(cors(corsOptions));

// parses incoming requests with urlencoded payloads
app.use(express.urlencoded({ extended: true }));

// parses incoming requests with JSON payloads
app.use(express.json());

// define the routes contained in `./routes/routes.js` under `/api`
app.use(apiPrefix, routes);

// return a JSON 404 response for unmatched routes
app.use(function (req, res) {
    res.status(404).send({ ok: false, error: 'Route not found' });
});

/*
    connects to the database, seeds initial records if empty, starts the
    minute-aligned expiry sweep, and binds the server to the port
*/
async function main() {
    try {
        // connects to the database
        await db.connect();

        // seeds sample records when collections are empty
        await seed.seedIfEmpty();
        await declineExpiredAppointments();
        // Replay any publication intent left pending by a process interruption.
        await facultyController.reconcilePendingPublications();

        // Consultation start times have minute precision. Finish each sweep before scheduling another.
        const scheduleExpiry = function () {
            const delay = 60000 - (Date.now() % 60000);
            setTimeout(async function () {
                try {
                    await declineExpiredAppointments();
                } catch (err) {
                    console.error('Unable to expire pending consultations:', err);
                } finally {
                    scheduleExpiry();
                }
            }, delay).unref();
        };
        scheduleExpiry();

        // binds the server to a specific port
        const server = app.listen(port, function () {
            console.log('app listening at port ' + port);
        });

        server.on('error', function (err) {
            console.error('Server failed to start:', err);
            process.exit(1);
        });
    } catch (err) {
        console.error('Application startup failed:', err);
        process.exit(1);
    }
}

main();
