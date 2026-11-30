const db = require('../models/db.js');
const User = require('../models/UserModel.js');
const Faculty = require('../models/FacultyModel.js');
const Student = require('../models/StudentModel.js');
const Schedule = require('../models/ScheduleModel.js');
const { randomUUID } = require('node:crypto');
const presentation = require('../utils/presentation.js');
const credentials = require('../utils/credentials.js');
const sessionAuth = require('../models/sessionAuth.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');

const MAX_ID_RETRIES = 3;

function isDuplicateKey(err, field) {
    if (!err || err.code !== 11000) return false;
    if (err.keyPattern && err.keyPattern[field]) return true;
    return typeof err.message === 'string' && err.message.indexOf(field) !== -1;
}

function parseAccountData(rawBody) {
    const body = rawBody || {};
    return {
        role: typeof body.role === 'string' ? body.role.trim().toLowerCase() : '',
        name: typeof body.name === 'string' ? body.name.trim() : '',
        email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
        department: typeof body.department === 'string' ? body.department.trim() : '',
        password: typeof body.password === 'string' ? body.password : ''
    };
}

async function createFacultyAccount(accountData) {
    const facultyId = 'f-' + randomUUID();
    const passwordHash = await credentials.hashPassword(accountData.password);
    const faculty = await db.insertOne(Faculty, {
        id: facultyId,
        role: 'faculty',
        name: accountData.name,
        email: accountData.email,
        passwordHash: passwordHash,
        isSeedAccount: false,
        rank: 'Faculty',
        department: accountData.department,
        specialties: [],
        office: 'To be announced',
        campus: 'Manila',
        bio: 'Profile details coming soon.'
    });

    if (!faculty) return null;
    try {
        const schedule = await db.insertOne(Schedule, {
            facultyId: facultyId,
            weekly: presentation.defaultWeeklyHours('To be announced', 'Manila'),
            exceptions: [],
            location: 'To be announced',
            campus: 'Manila',
            weeks: 4
        });
        if (!schedule) throw new Error('Schedule initialization failed.');
        return {
            user: sessionAuth.safeUser(faculty),
            schedule: {
                weekly: schedule.weekly,
                exceptions: schedule.exceptions,
                location: schedule.location,
                campus: schedule.campus,
                weeks: schedule.weeks
            }
        };
    } catch (err) {
        await db.deleteOne(Faculty, { id: facultyId });
        throw err;
    }
}

async function createStudentAccount(accountData) {
    const student = await db.insertOne(Student, {
        id: 's-' + randomUUID(),
        role: 'student',
        name: accountData.name,
        email: accountData.email,
        passwordHash: await credentials.hashPassword(accountData.password),
        isSeedAccount: false,
        program: 'Undeclared'
    });
    return student ? { user: sessionAuth.safeUser(student) } : null;
}

const ACCOUNT_CREATORS = new Map([
    ['faculty', createFacultyAccount],
    ['student', createStudentAccount]
]);

async function createAccountWithRetry(createAccount, accountData) {
    for (let attempt = 0; attempt < MAX_ID_RETRIES; attempt++) {
        try {
            return await createAccount(accountData);
        } catch (err) {
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) continue;
            throw err;
        }
    }
    return null;
}

const signupController = {
    postRegister: validation.withValidation([
        validation.validateBody(
            ['role', 'name', 'email', 'department', 'password', 'confirmPassword'],
            ['role', 'name', 'email', 'password', 'confirmPassword'],
            { role: 16, name: 100, email: 254, department: 120, password: 256, confirmPassword: 256 },
            validation.registrationCheck
        )
    ], async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const accountData = parseAccountData(req.body);
            const createAccount = ACCOUNT_CREATORS.get(accountData.role);
            if (!createAccount) {
                return res.status(400).send({ ok: false, error: 'Choose a valid account role.' });
            }

            const existing = await db.findMany(User, { email: accountData.email }, 'id email', {
                collation: { locale: 'en', strength: 2 },
                limit: 1
            });
            if (existing.length) {
                return res.status(409).send({ ok: false, error: 'An account with that email address already exists.' });
            }

            const account = await createAccountWithRetry(createAccount, accountData);
            if (!account) {
                return res.status(500).send({ ok: false, error: 'Unable to create account right now.' });
            }
            return res.status(201).send(Object.assign({ ok: true }, account));
        } catch (err) {
            if (isDuplicateKey(err, 'email')) {
                return res.status(409).send({ ok: false, error: 'An account with that email address already exists.' });
            }
            return httpErrors.respondError(res, err, 'Unable to create account right now.');
        }
    }),

    getCheckEmail: validation.withValidation([
        validation.validateQuery(['email'], ['email'], { email: 254 }, validation.emailCheck)
    ], async function (req, res) {
        try {
            const email = req.query.email.trim().toLowerCase();
            const existing = await db.findMany(User, { email: email }, 'id', {
                collation: { locale: 'en', strength: 2 },
                limit: 1
            });
            return res.send({ ok: true, available: existing.length === 0 });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to check email availability.');
        }
    })
};

module.exports = signupController;
