const db = require('../config/db.js');
const User = require('../models/UserModel.js');
const Faculty = require('../models/FacultyModel.js');
const Student = require('../models/StudentModel.js');
const Schedule = require('../models/ScheduleModel.js');
const { randomUUID } = require('node:crypto');
const presentation = require('../utils/presentation.js');
const credentials = require('../utils/credentials.js');
const sessionAuth = require('../middleware/sessionAuth.js');
const courseSectionSync = require('../services/courseSectionService.js');
const serializeSlotWrite = require('../utils/serializeSlotWrite.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');

const MAX_ID_RETRIES = 3;

function isDuplicateKey(err, field) {
    if (!err || err.code !== 11000) {
        return false;
    }
    return Boolean(err.keyPattern && err.keyPattern[field]);
}

function parseAccountData(rawBody) {
    const body = rawBody || {};
    return {
        role: typeof body.role === 'string'
            ? body.role.trim().toLowerCase()
            : '',
        name: typeof body.name === 'string'
            ? body.name.trim()
            : '',
        email: typeof body.email === 'string'
            ? body.email.trim().toLowerCase()
            : '',
        department: typeof body.department === 'string'
            ? body.department.trim()
            : '',
        campus: typeof body.campus === 'string' && body.campus.trim()
            ? body.campus.trim()
            : 'Manila',
        program: typeof body.program === 'string' && body.program.trim()
            ? body.program.trim()
            : 'Undeclared',
        yearLevel: typeof body.yearLevel === 'string'
            ? body.yearLevel.trim()
            : '',
        sectionIds: Array.isArray(body.sectionIds)
            ? body.sectionIds
            : [],
        classes: Array.isArray(body.classes)
            ? body.classes
            : [],
        password: typeof body.password === 'string'
            ? body.password
            : ''
    };
}

async function createFacultyAccount(accountData) {
    if (accountData.classes.length) {
        const conflict = await courseSectionSync.checkFacultyClassConflicts({
            facultyId: '',
            term: classPolicy.CURRENT_TERM,
            classes: accountData.classes
        });
        if (!conflict.ok) {
            return {
                conflict: true,
                status: conflict.status || 409,
                error: conflict.error,
                fieldErrors: { classes: conflict.error }
            };
        }
    }

    const facultyId = 'f-' + randomUUID();
    const passwordHash = await credentials.hashPassword(accountData.password);
    const faculty = await db.insertOne(Faculty, {
        id: facultyId,
        role: 'faculty',
        name: accountData.name,
        email: accountData.email,
        passwordHash: passwordHash,
        rank: 'Faculty',
        department: accountData.department,
        specialties: [],
        office: 'To be announced',
        campus: accountData.campus,
        bio: 'Profile details coming soon.'
    });

    if (!faculty) {
        return null;
    }
    let scheduleCreated = false;
    let syncResult = null;
    try {
        const schedule = await db.insertOne(Schedule, {
            facultyId: facultyId,
            weekly: presentation.defaultWeeklyHours('To be announced', accountData.campus),
            exceptions: [],
            location: 'To be announced',
            campus: accountData.campus,
            weeks: 4
        });
        if (!schedule) {
            throw new Error('Schedule initialization failed.');
        }
        scheduleCreated = true;

        if (accountData.classes.length) {
            syncResult = await courseSectionSync.syncFacultyClasses({
                facultyId: facultyId,
                term: classPolicy.CURRENT_TERM,
                classes: accountData.classes
            });
            if (!syncResult.ok) {
                await db.deleteOne(Schedule, { facultyId: facultyId });
                await db.deleteOne(Faculty, { id: facultyId });
                return {
                    conflict: true,
                    status: syncResult.status || 409,
                    code: syncResult.code,
                    error: syncResult.error,
                    fieldErrors: syncResult.fieldErrors || { classes: syncResult.error }
                };
            }
        }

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
        if (syncResult && syncResult.ok) {
            await courseSectionSync.rollbackFacultySync({
                facultyId: facultyId,
                createdSectionIds: syncResult.createdSectionIds,
                updatedSnapshots: syncResult.updatedSnapshots
            });
        }
        if (scheduleCreated) {
            await db.deleteOne(Schedule, { facultyId: facultyId });
        }
        await db.deleteOne(Faculty, { id: facultyId });
        throw err;
    }
}

async function createStudentAccount(accountData) {
    const studentId = 's-' + randomUUID();
    const student = await db.insertOne(Student, {
        id: studentId,
        role: 'student',
        name: accountData.name,
        email: accountData.email,
        passwordHash: await credentials.hashPassword(accountData.password),
        program: accountData.program,
        yearLevel: accountData.yearLevel,
        enrolledTerm: classPolicy.CURRENT_TERM,
        enrolledSectionIds: []
    });
    if (!student) {
        return null;
    }

    try {
        if (accountData.sectionIds.length > 0) {
            const syncResult = await courseSectionSync.syncStudentSelectedSections({
                studentId: studentId,
                term: classPolicy.CURRENT_TERM,
                sectionIds: accountData.sectionIds,
                previousSectionIds: []
            });
            if (!syncResult.ok) {
                await db.deleteOne(Student, { id: studentId });
                return {
                    conflict: true,
                    status: syncResult.status || 409,
                    code: syncResult.code,
                    error: syncResult.error,
                    fieldErrors: syncResult.fieldErrors || { sectionIds: syncResult.error }
                };
            }
            await db.updateOne(Student, { id: studentId }, { $set: { enrolledSectionIds: syncResult.sectionIds } });
            student.enrolledSectionIds = syncResult.sectionIds;
        }
        return { user: sessionAuth.safeUser(student) };
    } catch (err) {
        await db.deleteOne(Student, { id: studentId });
        throw err;
    }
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
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) {
                continue;
            }
            throw err;
        }
    }
    return null;
}

const signupController = {
    /* validates the registration request and creates a student or faculty account */
    postRegister: validation.withValidation([
        validation.validateBody(
            ['role', 'name', 'email', 'department', 'campus', 'program', 'yearLevel', 'sectionIds', 'classes', 'password', 'confirmPassword'],
            ['role', 'name', 'email', 'password', 'confirmPassword'],
            {
                role: 16,
                name: 100,
                email: 254,
                department: 120,
                campus: 20,
                program: 120,
                yearLevel: 40,
                sectionIds: 'array',
                classes: 'array',
                password: 256,
                confirmPassword: 256
            },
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

            const runCreate = function () {
                return createAccountWithRetry(createAccount, accountData);
            };
            const shouldSerializeSections = (accountData.role === 'student' && accountData.sectionIds.length)
                || (accountData.role === 'faculty' && accountData.classes.length);
            const account = shouldSerializeSections
                ? await serializeSlotWrite(['sections:' + classPolicy.CURRENT_TERM], runCreate)
                : await runCreate();

            if (!account) {
                return res.status(500).send({ ok: false, error: 'Unable to create account right now.' });
            }
            if (account.conflict) {
                return res.status(account.status || 409).send({
                    ok: false,
                    code: account.code,
                    error: account.error,
                    fieldErrors: account.fieldErrors || {}
                });
            }
            return res.status(201).send(Object.assign({ ok: true }, account));
        } catch (err) {
            if (isDuplicateKey(err, 'email')) {
                return res.status(409).send({ ok: false, error: 'An account with that email address already exists.' });
            }
            return httpErrors.respondError(res, err, 'Unable to create account right now.');
        }
    }),

    /* checks whether an email address is available during registration */
    getCheckEmail: validation.withValidation([
        validation.validateQuery(['email'], ['email'], { email: 254 }, validation.emailCheck)
    ], async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const email = req.query.email.trim().toLowerCase();
            const existing = await db.findOne(User, { email: email }, 'id', {
                lean: true,
                collation: { locale: 'en', strength: 2 }
            });
            return res.send({ ok: true, available: !existing });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to check email availability.');
        }
    })
};

module.exports = signupController;
