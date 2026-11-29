// import module `database` from `../models/db.js`
const db = require('../models/db.js');

// import User, Faculty, Student, and Schedule Mongoose models from `../models/`
const User = require('../models/UserModel.js');

const Faculty = require('../models/FacultyModel.js');

const Student = require('../models/StudentModel.js');

const Schedule = require('../models/ScheduleModel.js');

const presentation = require('../utils/presentation.js');

// maximum retry attempts when a generated user ID collides concurrently
const MAX_ID_RETRIES = 3;

/*
    strips sensitive, internal, and profile-only prose fields before sending user data to the client
*/
function sanitizeUser(doc) {
    if (doc == null) {
        return null;
    }
    var plain = typeof doc.toObject === 'function' ? doc.toObject() : Object.assign({}, doc);
    delete plain.pw;
    delete plain.__v;
    delete plain.bio;
    delete plain.education;
    delete plain.consultationStyle;
    return plain;
}

/*
    checks whether a MongoDB error is a duplicate-key error (code 11000) for a given field
*/
function isDuplicateKey(err, field) {
    if (!err || err.code !== 11000) {
        return false;
    }
    if (err.keyPattern && err.keyPattern[field]) {
        return true;
    }
    return typeof err.message === 'string' && err.message.indexOf(field) !== -1;
}

/*
    inserts a new Faculty document and initializes its default weekly Schedule record
    rolls back the Faculty document if schedule creation fails
*/
async function createFacultyAccount(allUsers, accountData) {
    var facultyId = presentation.nextUserId(allUsers, 'f');
    var facultyResponse = await db.insertOne(Faculty, {
        id: facultyId,
        role: 'faculty',
        name: accountData.name,
        email: accountData.email,
        pw: accountData.password,
        rank: 'Faculty',
        department: accountData.department || 'Software Technology',
        specialties: [],
        office: 'To be announced',
        campus: 'Manila',
        bio: 'Profile details coming soon.'
    });

    if (facultyResponse == null) {
        return null;
    }

    var scheduleResponse;
    try {
        scheduleResponse = await db.insertOne(Schedule, {
            facultyId: facultyId,
            weekly: presentation.defaultWeeklyHours('To be announced', 'Manila'),
            exceptions: [],
            location: 'To be announced',
            campus: 'Manila',
            weeks: 4
        });
    } catch (scheduleErr) {
        await db.deleteOne(Faculty, { id: facultyId });
        throw scheduleErr;
    }

    if (scheduleResponse == null) {
        await db.deleteOne(Faculty, { id: facultyId });
        return null;
    }

    return {
        user: sanitizeUser(facultyResponse),
        schedule: {
            weekly: scheduleResponse.weekly,
            exceptions: scheduleResponse.exceptions,
            location: scheduleResponse.location,
            campus: scheduleResponse.campus,
            weeks: scheduleResponse.weeks
        }
    };
}

/*
    inserts a new Student document with default program
*/
async function createStudentAccount(allUsers, accountData) {
    var studentId = presentation.nextUserId(allUsers, 's');
    var studentResponse = await db.insertOne(Student, {
        id: studentId,
        role: 'student',
        name: accountData.name,
        email: accountData.email,
        pw: accountData.password,
        program: 'Undeclared'
    });

    return studentResponse == null ? null : { user: sanitizeUser(studentResponse) };
}

// maps normalized registration roles to their respective creation helpers
const ACCOUNT_CREATORS = new Map([
    ['faculty', createFacultyAccount],
    ['student', createStudentAccount]
]);

/*
    extracts and normalizes registration fields from `req.body`
*/
function parseAccountData(rawBody) {
    var body = rawBody || {};
    var rawPassword = typeof body.password === 'string' ? body.password : '';
    var rawRole = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'student';
    return {
        role: rawRole || 'student',
        name: typeof body.name === 'string' ? body.name.trim() : '',
        email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
        department: typeof body.department === 'string' ? body.department.trim() : '',
        password: rawPassword
    };
}

/*
    attempts account insertion and retries on duplicate generated `id` collisions
*/
async function createAccountWithRetry(createAccount, accountData) {
    for (var attempt = 0; attempt < MAX_ID_RETRIES; attempt++) {
        var allUsers = await db.findMany(User, {}, 'id');
        try {
            return await createAccount(allUsers, accountData);
        } catch (err) {
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) {
                continue;
            }
            throw err;
        }
    }
    return null;
}

/*
    defines an object which contains functions executed as callback
    of each route for user registration and email availability checks
*/
const signupController = {

    /*
        executed when client submits `POST /api/register`
        validates role and email uniqueness, inserts the user into MongoDB, and returns the created account
    */
    postRegister: async function (req, res) {
        try {
            var accountData = parseAccountData(req.body);
            if (!accountData.name || !accountData.email) {
                return res.send({
                    ok: false,
                    error: 'Enter your name and email address.'
                });
            }
            if (!accountData.password.trim()) {
                return res.send({
                    ok: false,
                    error: 'Enter a password for your account.'
                });
            }

            var createAccount = ACCOUNT_CREATORS.get(accountData.role);
            if (!createAccount) {
                return res.send({
                    ok: false,
                    error: 'Choose a valid account role.'
                });
            }

            // check if email is already registered in MongoDB
            var existing = await db.findOne(User, { email: accountData.email }, 'email');
            if (existing != null) {
                return res.send({
                    ok: false,
                    error: 'An account with that email address already exists.'
                });
            }

            // insert new faculty or student document (with id collision retry)
            var account = await createAccountWithRetry(createAccount, accountData);
            if (account == null) {
                return res.status(500).send({
                    ok: false,
                    error: 'Unable to create account right now.'
                });
            }

            return res.send(Object.assign({ ok: true }, account));
        } catch (err) {
            if (isDuplicateKey(err, 'email')) {
                return res.send({
                    ok: false,
                    error: 'An account with that email address already exists.'
                });
            }
            console.error('Error inserting user document:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to create account right now.'
            });
        }
    },

    /*
        executed when client sends AJAX `GET /api/getCheckEmail`
        checks whether `req.query.email` already exists in the `users` collection
    */
    getCheckEmail: async function (req, res) {
        try {
            var email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
            if (!email) {
                return res.send(null);
            }

            // query database for an existing user with the requested email
            var result = await db.findOne(User, { email: email }, 'email');
            return res.send(result);
        } catch (err) {
            console.error('Error checking email availability:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to check email availability.'
            });
        }
    }

};

/*
    exports the object `signupController` (defined above)
    when another script exports from this file
*/
module.exports = signupController;
