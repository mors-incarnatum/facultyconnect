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
    if (explicitPath !== undefined) {
        return readRequiredHashFile(explicitPath);
    }

    try {
        return await readFile(RENDER_HASH_FILE, 'utf8');
    } catch (err) {
        if (err.code !== 'ENOENT') {
            throw seedError('UNREADABLE_SEED_PASSWORD_HASH_FILE');
        }
    }
    return readRequiredHashFile(LOCAL_HASH_FILE);
}

async function readRequiredHashFile(file) {
    try {
        return await readFile(file, 'utf8');
    } catch (err) {
        let code = 'UNREADABLE_SEED_PASSWORD_HASH_FILE';
        if (err.code === 'ENOENT') {
            code = 'MISSING_SEED_PASSWORD_HASH_FILE';
        }
        throw seedError(code);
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
    if (!hasExpectedHashEntries(hashes, users.length)) {
        throw seedError('INVALID_SEED_PASSWORD_HASH_FILE');
    }

    validateFixtureHashes(hashes, users);
    return hashes;
}

function hasExpectedHashEntries(hashes, expectedCount) {
    if (hashes === null) {
        return false;
    }
    if (typeof hashes !== 'object') {
        return false;
    }
    if (Array.isArray(hashes)) {
        return false;
    }
    return Object.keys(hashes).length === expectedCount;
}

function validateFixtureHashes(hashes, users) {
    const salts = new Set();
    for (const { id } of users) {
        const hash = hashes[id];
        if (typeof hash !== 'string') {
            throw seedError('INVALID_SEED_PASSWORD_HASH_FILE');
        }
        if (!BCRYPT_HASH.test(hash)) {
            throw seedError('INVALID_SEED_PASSWORD_HASH_FILE');
        }

        const salt = hash.slice(7, 29);
        if (salts.has(salt)) {
            throw seedError('INVALID_SEED_PASSWORD_HASH_FILE');
        }
        salts.add(salt);
    }
}

async function hasAppData(session) {
    for (const model of APP_MODELS) {
        if (await db.findOne(model, {}, '_id', { session: session, lean: true })) {
            return true;
        }
    }
    return false;
}

async function hasCompleteSeed() {
    for (const [model, records] of FIXTURE_GROUPS) {
        const key = fixtureKey(model);
        const ids = records.map(function (record) { return record[key]; });
        const matches = await db.findMany(model, { [key]: { $in: ids } }, key, { lean: true });
        if (matches.length !== records.length) {
            return false;
        }
    }
    return true;
}

function fixtureKey(model) {
    if (model === Schedule) {
        return 'facultyId';
    }
    return 'id';
}

function fixtureRows(model, records, hashes) {
    if (model !== Faculty && model !== Student) {
        return records;
    }
    return records.map(function (record) {
        if (Object.hasOwn(record, 'passwordHash')) {
            throw seedError('NONCANONICAL_SEED_FIELDS');
        }
        return Object.assign({}, record, { passwordHash: hashes[record.id] });
    });
}

async function prepareGroups(hashes) {
    const groups = [];
    for (const [model, records] of FIXTURE_GROUPS) {
        const rows = fixtureRows(model, records, hashes);
        await validateFixtureRows(model, rows);
        groups.push([model, rows]);
    }
    return groups;
}

async function initializeModels(groups) {
    const models = [User, ...groups.map(function ([model]) { return model; })];
    for (const model of models) {
        await model.init();
    }
}

async function isCompleteDuplicate(err, model) {
    if (!model || !isDuplicateKey(err, fixtureKey(model))) {
        return false;
    }
    return hasCompleteSeed();
}

async function seedIfEmpty() {
    if (await hasAppData()) {
        return false;
    }

    validateSeedFixtures(fixtures);
    const hashes = await loadFixtureHashes();
    const groups = await prepareGroups(hashes);

    // Wait for indexes before opening the transaction. Concurrent startups insert the same unique IDs.
    await initializeModels(groups);

    let seeded = false;
    let insertingModel = null;
    try {
        await db.transaction(async function (session) {
            seeded = false;
            insertingModel = null;
            if (await hasAppData(session)) {
                return;
            }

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
        if (await isCompleteDuplicate(err, insertingModel)) {
            return false;
        }
        throw err;
    }
}

module.exports = { seedIfEmpty: seedIfEmpty };
