const schedulePolicy = require('../../../shared/schedulePolicy.mjs');

const EMAIL_PATTERN = /^(?=.{3,254}$)(?!.*[\x00-\x20\x7f])(?:[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*)@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const BLANK_VALUES = [undefined, null, ''];

const BODY_TYPE_VALIDATORS = {
    object: function (value) {
        if (isPlainObject(value)) {
            return '';
        }
        return 'Use a valid object.';
    },
    array: function (value) {
        if (Array.isArray(value)) {
            return '';
        }
        return 'Use a valid list.';
    },
    number: function (value) {
        if (typeof value !== 'number') {
            return 'Use a valid number.';
        }
        if (Number.isFinite(value)) {
            return '';
        }
        return 'Use a valid number.';
    },
    boolean: function (value) {
        if (typeof value === 'boolean') {
            return '';
        }
        return 'Use a valid true/false value.';
    }
};

function isPlainObject(value) {
    if (value === null || typeof value !== 'object') {
        return false;
    }
    return !Array.isArray(value);
}

function onlyKeys(value, allowed) {
    return Object.keys(value).every(function (key) {
        return allowed.indexOf(key) !== -1;
    });
}

function isValidId(value) {
    return typeof value === 'string' && ID_PATTERN.test(value);
}

function isTrimmedLengthBetween(value, minLen, maxLen) {
    if (typeof value !== 'string') {
        return false;
    }
    const len = value.trim().length;
    return len >= minLen && len <= maxLen;
}

function isNonEmptyText(value) {
    return typeof value === 'string' && value.trim().length > 0;
}

function sendInvalid(res, fields) {
    return res.status(400).send({
        ok: false,
        error: 'Invalid request.',
        fieldErrors: fields || {}
    });
}

function collectMissingQueryFields(query, required, fields) {
    required.forEach(function (key) {
        if (!isNonEmptyText(query[key])) {
            fields[key] = 'This value is required.';
        }
    });
}

function collectQueryValueErrors(query, keys, limits, fields) {
    keys.forEach(function (key) {
        if (typeof query[key] !== 'string') {
            fields[key] = 'Use a single text value.';
            return;
        }
        if (query[key].length > (limits[key] || 256)) {
            fields[key] = 'This value is too long.';
        }
    });
}

function runCustomCheck(check, payload, res, next) {
    let custom = null;
    if (check) {
        custom = check(payload);
    }
    if (custom) {
        return sendInvalid(res, custom);
    }
    return next();
}

function validateQuery(allowed, required, limits, check) {
    return function (req, res, next) {
        const query = req.query || {};
        const keys = Object.keys(query);
        if (!onlyKeys(query, allowed)) {
            return sendInvalid(res);
        }
        const fields = {};
        collectMissingQueryFields(query, required, fields);
        collectQueryValueErrors(query, keys, limits, fields);
        if (Object.keys(fields).length) {
            return sendInvalid(res, fields);
        }
        return runCustomCheck(check, query, res, next);
    };
}

function isJsonRequest(req) {
    const rawHeader = req.get('Content-Type') || '';
    const contentType = rawHeader.split(';')[0].trim().toLowerCase();
    return contentType === 'application/json';
}

function validateStringLimit(value, limit) {
    if (typeof value !== 'string') {
        return 'Use a text value.';
    }
    if (value.length > limit) {
        return 'This value is too long.';
    }
    return '';
}

function validateBodyField(value, limit, isRequired) {
    if (limit === undefined) {
        return 'This value is not supported.';
    }
    if (value === null && !isRequired) {
        if (typeof limit === 'number') {
            return '';
        }
    }
    if (typeof limit === 'number') {
        return validateStringLimit(value, limit);
    }
    const validator = BODY_TYPE_VALIDATORS[limit];
    if (validator) {
        return validator(value);
    }
    return '';
}

function collectRequiredBodyErrors(body, required, fields) {
    required.forEach(function (key) {
        if (BLANK_VALUES.includes(body[key])) {
            fields[key] = 'This value is required.';
        }
    });
}

function collectBodyFieldErrors(body, required, limits, fields) {
    Object.keys(body).forEach(function (key) {
        const err = validateBodyField(body[key], limits[key], required.includes(key));
        if (err) {
            fields[key] = err;
        }
    });
}

function hasValidBodyEnvelope(req, body, allowed) {
    if (!isJsonRequest(req) || !isPlainObject(body)) {
        return false;
    }
    return onlyKeys(body, allowed);
}

function validateBody(allowed, required, limits, check) {
    return function (req, res, next) {
        const body = req.body;
        if (!hasValidBodyEnvelope(req, body, allowed)) {
            return sendInvalid(res);
        }
        const fields = {};
        collectRequiredBodyErrors(body, required, fields);
        collectBodyFieldErrors(body, required, limits, fields);
        if (Object.keys(fields).length) {
            return sendInvalid(res, fields);
        }
        return runCustomCheck(check, body, res, next);
    };
}

function validateIdParam(req, res, next) {
    const id = req.params && req.params.id;
    if (!isValidId(id)) {
        return sendInvalid(res, { id: 'Use a valid ID.' });
    }
    return next();
}

function withValidation(middlewares, handler) {
    return function (req, res, next) {
        let checks = middlewares;
        if (typeof middlewares === 'function') {
            checks = middlewares(req);
        }
        let index = 0;

        function run(err) {
            if (err) {
                return next(err);
            }
            if (res.headersSent) {
                return undefined;
            }
            if (index === checks.length) {
                return handler(req, res, next);
            }
            return checks[index++](req, res, run);
        }

        return run();
    };
}

function checkEmail(email) {
    if (typeof email !== 'string' || email.length > 254) {
        return false;
    }
    return EMAIL_PATTERN.test(email);
}

function validDate(value) {
    return schedulePolicy.isValidCalendarDate(value);
}

module.exports = {
    isPlainObject: isPlainObject,
    onlyKeys: onlyKeys,
    isValidId: isValidId,
    isTrimmedLengthBetween: isTrimmedLengthBetween,
    isNonEmptyText: isNonEmptyText,
    sendInvalid: sendInvalid,
    validateQuery: validateQuery,
    validateBody: validateBody,
    validateIdParam: validateIdParam,
    withValidation: withValidation,
    checkEmail: checkEmail,
    validDate: validDate
};
