const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const db = require('./db.js');
const User = require('./UserModel.js');
const MigrationState = require('./CredentialMigrationStateModel.js');
const fixtureIdentities = require('./fixtureIdentities.js');
const credentials = require('../utils/credentials.js');

const STATE_ID = 'legacy-pw-to-password-hash-v1';
const DEFAULT_BATCH_SIZE = 100;
const MAX_BATCH_SIZE = 500;
const CURSOR_VERSION = 2;
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;

function isBcryptHash(value) {
    return typeof value === 'string' && BCRYPT_HASH_PATTERN.test(value);
}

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

async function normalizedEmailConflict(email, currentId) {
    if (typeof email !== 'string' || !email.trim()) return true;
    const normalizedEmail = email.trim().toLowerCase();
    const filter = {
        $expr: {
            $eq: [
                { $toLower: { $trim: { input: { $ifNull: ['$email', ''] } } } },
                normalizedEmail
            ]
        }
    };
    if (currentId) filter._id = { $ne: currentId };
    const matches = await db.findMany(User, filter, '_id', { limit: 1 });
    return matches.length > 0;
}

async function getLegacyBatch(after, limit) {
    const filter = { pw: { $exists: true } };
    if (after) filter._id = { $gt: after };
    return db.findMany(User, filter, '_id email passwordHash +pw', {
        sort: { _id: 1 },
        limit: limit,
        lean: true
    });
}

async function saveProgress(lastProcessedId) {
    await db.updateOne(MigrationState, { id: STATE_ID }, {
        $set: {
            lastProcessedId: lastProcessedId,
            cursorVersion: CURSOR_VERSION,
            updatedAt: new Date()
        }
    }, { upsert: true });
}

async function markFixtureAccounts() {
    const identities = fixtureIdentities.fixtureIdentityFilters();
    if (identities.length) {
        await db.updateMany(User, { $or: identities }, { $set: { isSeedAccount: true } });
    }
}

async function runConnectedMigration(options) {
    if (options.mode === 'apply') {
        await markFixtureAccounts();
    }
    const state = options.mode === 'apply' && !options.after
        ? await db.findOne(MigrationState, { id: STATE_ID })
        : null;
    const resumableCursor = state && state.cursorVersion === CURSOR_VERSION && state.lastProcessedId
        ? String(state.lastProcessedId)
        : null;
    let cursor = options.after || resumableCursor;
    const totals = { scanned: 0, migrated: 0, legacyRemoved: 0, overLimit: 0, emailConflicts: 0 };
    let lastBatchSize = 0;
    let stoppedAtBlocker = false;

    while (true) {
        const batch = await getLegacyBatch(cursor, options.limit);
        lastBatchSize = batch.length;
        if (!batch.length) break;
        let blockedInBatch = false;

        for (let i = 0; i < batch.length; i++) {
            const user = batch[i];
            const id = String(user._id);
            totals.scanned++;

            // A valid existing bcrypt hash is authoritative. Remove only the exact
            // legacy value observed in this read, without renaming the account email.
            if (isBcryptHash(user.passwordHash)) {
                if (options.mode === 'apply') {
                    const removed = await db.updateOne(User, {
                        _id: user._id,
                        passwordHash: user.passwordHash,
                        pw: user.pw
                    }, {
                        $unset: { pw: 1 }
                    });
                    if (removed.matchedCount !== 1) {
                        throw new Error('Legacy credential changed while migration was in progress.');
                    }
                    await saveProgress(user._id);
                    totals.legacyRemoved++;
                }
                if (!blockedInBatch) cursor = id;
                continue;
            }

            // Lean reads preserve malformed BSON values. Do not attempt a
            // recovery CAS against a non-string hash whose stored type is not
            // represented faithfully by the User schema.
            if (user.passwordHash !== undefined && user.passwordHash !== null
                && typeof user.passwordHash !== 'string') {
                blockedInBatch = true;
                if (options.mode === 'apply') break;
                continue;
            }

            // A missing or malformed hash is recoverable only when the legacy
            // plaintext is itself usable. Otherwise leave both values untouched
            // and keep the cursor before this row for a later remediation run.
            if (typeof user.pw !== 'string' || !credentials.isPasswordWithinLimit(user.pw)) {
                totals.overLimit++;
                blockedInBatch = true;
                if (options.mode === 'apply') break;
                continue;
            }

            if (await normalizedEmailConflict(user.email, user._id)) {
                totals.emailConflicts++;
                blockedInBatch = true;
                if (options.mode === 'apply') break;
                continue;
            }

            if (options.mode === 'apply') {
                const passwordHash = await credentials.hashPassword(user.pw);
                const migrationFilter = { _id: user._id, pw: user.pw };
                if (typeof user.passwordHash === 'undefined') {
                    migrationFilter.passwordHash = { $exists: false };
                } else {
                    migrationFilter.passwordHash = user.passwordHash;
                }
                const migrated = await db.updateOne(User, migrationFilter, {
                    $set: {
                        passwordHash: passwordHash,
                        email: user.email.trim().toLowerCase()
                    },
                    $unset: { pw: 1 }
                });
                if (migrated.matchedCount !== 1) {
                    throw new Error('Legacy credential changed while migration was in progress.');
                }
                await saveProgress(user._id);
                totals.migrated++;
            }
            if (!blockedInBatch) cursor = id;
        }

        // Keep the resume cursor before a blocker so a later run cannot skip it.
        if (blockedInBatch) {
            stoppedAtBlocker = true;
            break;
        }
        if (options.mode === 'apply') break;
        if (batch.length < options.limit) break;
    }

    return Object.assign(totals, {
        resumeAfter: cursor,
        remainingMayExist: options.mode === 'apply'
            && (stoppedAtBlocker || lastBatchSize === options.limit)
    });
}

async function runMigration(options) {
    try {
        await db.connect();
        return await runConnectedMigration(options);
    } finally {
        try {
            await db.disconnect();
        } catch (err) {
            // Preserve the migration result or failure while still attempting connection cleanup.
        }
    }
}

if (require.main === module) {
    let options;
    try {
        options = parseOptions(process.argv.slice(2));
    } catch (err) {
        console.error((err && typeof err.message === 'string' ? err.message : 'Credential migration options are invalid.')
            + ' Usage: npm run credentials:migrate -- --dry-run|--apply [--limit N] [--after OBJECT_ID]');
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
    isBcryptHash: isBcryptHash,
    fixtureIdentityFilters: fixtureIdentities.fixtureIdentityFilters,
    normalizedEmailConflict: normalizedEmailConflict,
    getLegacyBatch: getLegacyBatch,
    runMigration: runMigration
};
