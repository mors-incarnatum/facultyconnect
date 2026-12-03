const bcrypt = require('bcryptjs');

const WORK_FACTOR = 10;
const { MAX_PASSWORD_BYTES } = require('../../shared/passwordPolicy.mjs');

function passwordByteLength(password) {
    return Buffer.byteLength(password, 'utf8');
}

function isPasswordWithinLimit(password) {
    if (typeof password !== 'string') {
        return false;
    }
    if (password.length === 0) {
        return false;
    }
    return passwordByteLength(password) <= MAX_PASSWORD_BYTES;
}

async function hashPassword(password) {
    if (!isPasswordWithinLimit(password)) {
        throw new TypeError('Password must be between 1 and 72 UTF-8 bytes.');
    }
    return await bcrypt.hash(password, WORK_FACTOR);
}

async function comparePassword(password, passwordHash) {
    if (!isPasswordWithinLimit(password)) {
        return false;
    }
    if (typeof passwordHash !== 'string') {
        return false;
    }
    if (!passwordHash) {
        return false;
    }
    try {
        return await bcrypt.compare(password, passwordHash);
    } catch (err) {
        return false;
    }
}

module.exports = {
    WORK_FACTOR: WORK_FACTOR,
    MAX_PASSWORD_BYTES: MAX_PASSWORD_BYTES,
    passwordByteLength: passwordByteLength,
    isPasswordWithinLimit: isPasswordWithinLimit,
    hashPassword: hashPassword,
    comparePassword: comparePassword
};
