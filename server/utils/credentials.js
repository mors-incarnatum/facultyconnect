const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');

const WORK_FACTOR = 10;
const MAX_PASSWORD_BYTES = 72;
let dummyHashPromise = createDummyHashPromise();

function createDummyHashPromise() {
    const promise = hashAsync(crypto.randomBytes(32).toString('hex'));
    promise.catch(function () {});
    return promise;
}

function initialize() {
    return dummyHashPromise;
}

function hashAsync(password) {
    return new Promise(function (resolve, reject) {
        bcrypt.hash(password, WORK_FACTOR, function (err, hash) {
            if (err) return reject(err);
            resolve(hash);
        });
    });
}

function compareAsync(password, passwordHash) {
    return new Promise(function (resolve, reject) {
        bcrypt.compare(password, passwordHash, function (err, matches) {
            if (err) return reject(err);
            resolve(matches);
        });
    });
}

function passwordByteLength(password) {
    return Buffer.byteLength(password, 'utf8');
}

function isPasswordWithinLimit(password) {
    return typeof password === 'string'
        && password.length > 0
        && passwordByteLength(password) <= MAX_PASSWORD_BYTES;
}

async function hashPassword(password) {
    if (!isPasswordWithinLimit(password)) {
        throw new TypeError('Password must be between 1 and 72 UTF-8 bytes.');
    }
    return hashAsync(password);
}

async function comparePassword(password, passwordHash) {
    if (!isPasswordWithinLimit(password) || typeof passwordHash !== 'string' || !passwordHash) {
        return false;
    }
    try {
        return await compareAsync(password, passwordHash);
    } catch (err) {
        return false;
    }
}

async function compareUnknownAccount(password) {
    const candidate = isPasswordWithinLimit(password) ? password : 'invalid-password-candidate';
    try {
        await compareAsync(candidate, await dummyHashPromise);
    } catch (err) {
        dummyHashPromise = createDummyHashPromise();
        dummyHashPromise.catch(function () {});
        return false;
    }
    return false;
}

module.exports = {
    WORK_FACTOR: WORK_FACTOR,
    MAX_PASSWORD_BYTES: MAX_PASSWORD_BYTES,
    initialize: initialize,
    passwordByteLength: passwordByteLength,
    isPasswordWithinLimit: isPasswordWithinLimit,
    hashPassword: hashPassword,
    comparePassword: comparePassword,
    compareUnknownAccount: compareUnknownAccount
};
