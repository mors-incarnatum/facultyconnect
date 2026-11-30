const db = require('./db.js');
const User = require('./UserModel.js');
const MigrationState = require('./CredentialMigrationStateModel.js');
const initialData = require('./initialData.json');
const credentials = require('../utils/credentials.js');

const STATE_ID = 'legacy-pw-to-password-hash-v1';
const DEFAULT_BATCH_SIZE = 100;
const MAX_BATCH_SIZE = 500;

function parseOptions(args) {
    const options = { mode: null, limit: DEFAULT_BATCH_SIZE, after: null };
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--dry-run' || args[i] === '--apply') {
            if (options.mode) throw new Error('Choose exactly one migration mode.');
            options.mode = args[i].slice(2);
        } else if (args[i] === '--limit' && args[i + 1]) {
            options.limit = Number(args[++i]);
        } else if (args[i] === '--after' && args[i + 1]) {
            options.after = args[++i];
        } else {
            throw new Error('Unsupported migration option.');
        }
    }
    if (!options.mode) throw new Error('Specify --dry-run or --apply.');
    if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > MAX_BATCH_SIZE) {
        throw new Error('Batch size must be between 1 and 500.');
    }
    if (options.after && !/^[a-f\d]{24}$/i.test(options.after)) {
        throw new Error('The resume cursor must be a MongoDB object ID.');
    }
    return options;
}

async function normalizedEmailConflict(email) {
    if (typeof email !== 'string' || !email.trim()) return true;
    const matches = await db.findMany(User, { email: email.trim().toLowerCase() }, '_id email', {
        collation: { locale: 'en', strength: 2 },
        limit: 2
    });
    return matches.length > 1;
}

async function getLegacyBatch(after, limit) {
    const filter = { pw: { $exists: true } };
    if (after) filter._id = { $gt: after };
    return db.findMany(User, filter, '_id email passwordHash +pw', {
        sort: { _id: 1 },
        limit: limit
    });
}

async function saveProgress(lastProcessedId) {
    await db.updateOne(MigrationState, { id: STATE_ID }, {
        $set: { lastProcessedId: lastProcessedId, updatedAt: new Date() }
    }, { upsert: true });
}

async function markFixtureAccounts() {
    const records = (initialData.initialFaculty || []).concat(initialData.initialStudents || []);
    const fixtureIds = Array.from(new Set(records
        .map(function (record) { return record.id; })
        .filter(function (id) { return typeof id === 'string' && id; })));
    const fixtureEmails = Array.from(new Set(records
        .map(function (record) {
            return typeof record.email === 'string' ? record.email.trim().toLowerCase() : '';
        })
        .filter(Boolean)));

    if (fixtureIds.length) {
        await db.updateMany(User, { id: { $in: fixtureIds } }, { $set: { isSeedAccount: true } });
    }
    if (fixtureEmails.length) {
        await db.updateMany(
            User,
            { email: { $in: fixtureEmails } },
            { $set: { isSeedAccount: true } },
            { collation: { locale: 'en', strength: 2 } }
        );
    }
}

async function runMigration(options) {
    await db.connect();
    if (options.mode === 'apply') {
        await markFixtureAccounts();
    }
    const state = options.mode === 'apply' && !options.after
        ? await db.findOne(MigrationState, { id: STATE_ID })
        : null;
    let cursor = options.after || (state && state.lastProcessedId ? String(state.lastProcessedId) : null);
    const totals = { scanned: 0, migrated: 0, legacyRemoved: 0, overLimit: 0, emailConflicts: 0 };
    let lastBatchSize = 0;

    while (true) {
        const batch = await getLegacyBatch(cursor, options.limit);
        lastBatchSize = batch.length;
        if (!batch.length) break;

        for (let i = 0; i < batch.length; i++) {
            const user = batch[i];
            const id = String(user._id);
            totals.scanned++;

            if (user.passwordHash) {
                if (options.mode === 'apply') {
                    const removed = await db.updateOne(User, { _id: user._id, pw: user.pw }, { $unset: { pw: 1 } });
                    if (removed.matchedCount !== 1) {
                        throw new Error('Legacy credential changed while migration was in progress.');
                    }
                    await saveProgress(user._id);
                    totals.legacyRemoved++;
                }
                cursor = id;
                continue;
            }

            if (typeof user.pw !== 'string' || !credentials.isPasswordWithinLimit(user.pw)) {
                totals.overLimit++;
                if (options.mode === 'apply') await saveProgress(user._id);
                cursor = id;
                continue;
            }

            if (await normalizedEmailConflict(user.email)) {
                totals.emailConflicts++;
                if (options.mode === 'apply') await saveProgress(user._id);
                cursor = id;
                continue;
            }

            if (options.mode === 'apply') {
                const passwordHash = await credentials.hashPassword(user.pw);
                const migrated = await db.updateOne(User, {
                    _id: user._id,
                    pw: user.pw,
                    passwordHash: { $exists: false }
                }, {
                    $set: { passwordHash: passwordHash },
                    $unset: { pw: 1 }
                });
                if (migrated.matchedCount !== 1) {
                    throw new Error('Legacy credential changed while migration was in progress.');
                }
                await saveProgress(user._id);
                totals.migrated++;
            }
            cursor = id;
        }

        if (options.mode === 'apply') break;
        if (batch.length < options.limit) break;
    }

    return Object.assign(totals, {
        resumeAfter: cursor,
        remainingMayExist: options.mode === 'apply' && lastBatchSize === options.limit
    });
}

if (require.main === module) {
    let options;
    try {
        options = parseOptions(process.argv.slice(2));
    } catch (err) {
        console.error('Credential migration options are invalid.');
        process.exitCode = 2;
    }

    if (options) {
        runMigration(options).then(function (totals) {
            console.log(JSON.stringify({
                mode: options.mode,
                scanned: totals.scanned,
                migrated: totals.migrated,
                legacyRemoved: totals.legacyRemoved,
                overLimit: totals.overLimit,
                emailConflicts: totals.emailConflicts,
                resumeAfter: totals.resumeAfter,
                remainingMayExist: totals.remainingMayExist
            }));
        }).catch(function () {
            console.error('Credential migration stopped safely; no credential values were logged.');
            process.exitCode = 1;
        });
    }
}

module.exports = {
    parseOptions: parseOptions,
    normalizedEmailConflict: normalizedEmailConflict,
    getLegacyBatch: getLegacyBatch,
    runMigration: runMigration
};
