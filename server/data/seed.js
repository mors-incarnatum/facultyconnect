const { readFile } = require('node:fs/promises');
const path = require('node:path');
const db = require('../config/db.js');
const User = require('../models/UserModel.js');
const Faculty = require('../models/FacultyModel.js');
const Student = require('../models/StudentModel.js');
const CourseSection = require('../models/CourseSectionModel.js');
const Slot = require('../models/SlotModel.js');
const Appointment = require('../models/AppointmentModel.js');
const Schedule = require('../models/ScheduleModel.js');
const { isDuplicateKey } = require('../utils/mongoErrors.js');
const fixtures = require('./initialData.json');
const { validateSeedFixtures, validateFixtureRows } = require('./validateSeedFixtures.js');

const RENDER_HASH_FILE = '/etc/secrets/seed-password-hashes.json';
const LOCAL_HASH_FILE = path.join(__dirname, '.seed-password-hashes.json');
const BCRYPT_HASH = /^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/;

const APP_MODELS = [User, CourseSection, Slot, Appointment, Schedule];
const FIXTURE_GROUPS = [
    [Faculty, fixtures.initialFaculty],
    [Student, fixtures.initialStudents],
    [CourseSection, fixtures.initialCourseSections],
    [Slot, fixtures.initialSlots],
    [Appointment, fixtures.initialAppointments],
    [Schedule, fixtures.initialSchedules]
];

function seedError(code) {
    const err = new Error();
    err.code = code;
    return err;
}

async function readPrivateHashFile() {
    const explicitPath = process.env.SEED_PASSWORD_HASH_FILE;
    if (explicitPath !== undefined) return readRequiredHashFile(explicitPath);

    try {
        return await readFile(RENDER_HASH_FILE, 'utf8');
    } catch (err) {
        if (err.code !== 'ENOENT') throw seedError('UNREADABLE_SEED_PASSWORD_HASH_FILE');
    }
    return readRequiredHashFile(LOCAL_HASH_FILE);
}

async function readRequiredHashFile(file) {
    try {
        return await readFile(file, 'utf8');
    } catch (err) {
        throw seedError(err.code === 'ENOENT' ? 'MISSING_SEED_PASSWORD_HASH_FILE' : 'UNREADABLE_SEED_PASSWORD_HASH_FILE');
    }
}

async function loadFixtureHashes() {
    const contents = await readPrivateHashFile();
    let hashes;
    try {
        hashes = JSON.parse(contents);
    } catch (err) {
        // JSON parser errors can include part of the credential file.
        throw seedError('INVALID_SEED_PASSWORD_HASH_FILE');
    }

    const users = fixtures.initialFaculty.concat(fixtures.initialStudents);
    if (!hashes || typeof hashes !== 'object' || Array.isArray(hashes) || Object.keys(hashes).length !== users.length) {
        throw seedError('INVALID_SEED_PASSWORD_HASH_FILE');
    }

    const salts = new Set();
    for (const { id } of users) {
        const hash = hashes[id];
        if (typeof hash !== 'string' || !BCRYPT_HASH.test(hash) || salts.has(hash.slice(7, 29))) {
            throw seedError('INVALID_SEED_PASSWORD_HASH_FILE');
        }
        salts.add(hash.slice(7, 29));
    }
    return hashes;
}

async function hasAppData(session) {
    for (const model of APP_MODELS) {
        if (await db.findOne(model, {}, '_id', { session: session, lean: true })) return true;
    }
    return false;
}

async function hasCompleteSeed() {
    for (const [model, records] of FIXTURE_GROUPS) {
        const key = model === Schedule ? 'facultyId' : 'id';
        const ids = records.map(function (record) { return record[key]; });
        const matches = await db.findMany(model, { [key]: { $in: ids } }, key, { lean: true });
        if (matches.length !== records.length) return false;
    }
    return true;
}

async function seedIfEmpty() {
    if (await hasAppData()) return false;

    validateSeedFixtures(fixtures);
    const hashes = await loadFixtureHashes();
    const groups = [];
    for (const [model, records] of FIXTURE_GROUPS) {
        const rows = model === Faculty || model === Student
            ? records.map(function (record) {
                if (Object.hasOwn(record, 'passwordHash')) throw seedError('NONCANONICAL_SEED_FIELDS');
                return Object.assign({}, record, { passwordHash: hashes[record.id] });
            })
            : records;
        await validateFixtureRows(model, rows);
        groups.push([model, rows]);
    }

    // Wait for indexes before opening the transaction. Concurrent startups insert the same unique IDs.
    for (const model of [User, ...groups.map(function ([model]) { return model; })]) {
        await model.init();
    }

    let seeded = false;
    let insertingModel = null;
    try {
        await db.transaction(async function (session) {
            seeded = false;
            insertingModel = null;
            if (await hasAppData(session)) return;

            for (const [model, rows] of groups) {
                insertingModel = model;
                await db.insertMany(model, rows, { session: session });
            }
            insertingModel = null;
            seeded = true;
        });
        return seeded;
    } catch (err) {
        // A second starter may hit the committed unique IDs before retrying its transaction.
        if (insertingModel && isDuplicateKey(err, insertingModel === Schedule ? 'facultyId' : 'id')
            && await hasCompleteSeed()) return false;
        throw err;
    }
}

module.exports = { seedIfEmpty: seedIfEmpty };
