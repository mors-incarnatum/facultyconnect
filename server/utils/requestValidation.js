const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const CAMPUSES = ['Manila', 'Laguna', ''];
const SCHEDULE_WEEKS = [1, 2, 3, 4, 6, 8, 12, 16];
const STATUSES = ['pending', 'confirmed', 'completed', 'declined', 'cancelled'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function onlyKeys(value, allowed) {
    return Object.keys(value).every(function (key) {
        return allowed.indexOf(key) !== -1;
    });
}

function sendInvalid(res, fields) {
    return res.status(400).send({
        ok: false,
        error: 'Invalid request.',
        fieldErrors: fields || {}
    });
}

function validateQuery(allowed, required, limits, check) {
    return function (req, res, next) {
        const query = req.query || {};
        const keys = Object.keys(query);
        if (!keys.every(function (key) { return allowed.indexOf(key) !== -1; })) {
            return sendInvalid(res);
        }

        const fields = {};
        required.forEach(function (key) {
            if (typeof query[key] !== 'string' || !query[key].trim()) {
                fields[key] = 'This value is required.';
            }
        });
        keys.forEach(function (key) {
            if (typeof query[key] !== 'string') {
                fields[key] = 'Use a single text value.';
                return;
            }
            if (query[key].length > (limits[key] || 256)) {
                fields[key] = 'This value is too long.';
            }
        });
        if (Object.keys(fields).length) return sendInvalid(res, fields);
        const custom = check ? check(query) : null;
        if (custom) return sendInvalid(res, custom);
        next();
    };
}

function validateBody(allowed, required, limits, check) {
    return function (req, res, next) {
        const body = req.body;
        const contentType = (req.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        if (contentType !== 'application/json' || !isPlainObject(body) || !onlyKeys(body, allowed)) {
            return sendInvalid(res);
        }

        const fields = {};
        required.forEach(function (key) {
            if (body[key] === undefined || body[key] === null || body[key] === '') {
                fields[key] = 'This value is required.';
            }
        });
        Object.keys(body).forEach(function (key) {
            const value = body[key];
            const limit = limits[key];
            if (limit === 'object' && !isPlainObject(value)) {
                fields[key] = 'Use a valid object.';
            } else if (limit === 'array' && !Array.isArray(value)) {
                fields[key] = 'Use a valid list.';
            } else if (typeof limit === 'number' && (typeof value !== 'string' || value.length > limit)) {
                fields[key] = typeof value === 'string' ? 'This value is too long.' : 'Use a text value.';
            } else if (limit === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) {
                fields[key] = 'Use a valid number.';
            } else if (limit === 'boolean' && typeof value !== 'boolean') {
                fields[key] = 'Use a valid true/false value.';
            }
        });
        if (Object.keys(fields).length) return sendInvalid(res, fields);
        const custom = check ? check(body) : null;
        if (custom) return sendInvalid(res, custom);
        next();
    };
}

function validateIdParam(req, res, next) {
    const id = req.params && req.params.id;
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
        return sendInvalid(res, { id: 'Use a valid resource identifier.' });
    }
    next();
}

function withValidation(middlewares, handler) {
    return function (req, res, next) {
        const checks = typeof middlewares === 'function' ? middlewares(req) : middlewares;
        let index = 0;

        function run(err) {
            if (err) return next(err);
            if (res.headersSent) return;
            if (index === checks.length) return handler(req, res, next);
            return checks[index++](req, res, run);
        }

        return run();
    };
}

function checkEmail(email) {
    return typeof email === 'string'
        && email.length <= 254
        && EMAIL_PATTERN.test(email.trim());
}

function validDate(value) {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateSchedule(schedule) {
    const errors = {};
    if (!isPlainObject(schedule)
        || !onlyKeys(schedule, ['weekly', 'exceptions', 'weeks', 'location', 'campus'])
        || !Array.isArray(schedule.weekly)
        || !Array.isArray(schedule.exceptions)
        || !SCHEDULE_WEEKS.includes(schedule.weeks)
        || typeof schedule.location !== 'string'
        || schedule.location.length > 120
        || typeof schedule.campus !== 'string'
        || !CAMPUSES.includes(schedule.campus)
        || schedule.weekly.length > 7
        || schedule.exceptions.length > 100) {
        return { schedule: 'Use a valid weekly schedule.' };
    }

    const seenDays = new Set();
    for (let i = 0; i < schedule.weekly.length; i++) {
        const row = schedule.weekly[i];
        if (!isPlainObject(row)
            || !onlyKeys(row, ['day', 'enabled', 'intervals'])
            || !DAYS.includes(row.day)
            || seenDays.has(row.day)
            || typeof row.enabled !== 'boolean'
            || !Array.isArray(row.intervals)
            || row.intervals.length > 12) {
            errors['schedule.weekly'] = 'Use unique weekdays and valid availability rows.';
            break;
        }
        seenDays.add(row.day);
        if (row.enabled && row.intervals.length === 0) {
            errors['schedule.weekly'] = 'Each enabled weekday needs at least one interval.';
            break;
        }
        let previousIntervalEnd = '';
        for (let j = 0; j < row.intervals.length; j++) {
            const interval = row.intervals[j];
            if (!isPlainObject(interval)
                || !onlyKeys(interval, ['start', 'end', 'location', 'campus'])
                || typeof interval.start !== 'string'
                || !TIME_PATTERN.test(interval.start)
                || typeof interval.end !== 'string'
                || !TIME_PATTERN.test(interval.end)
                || typeof interval.location !== 'string'
                || interval.location.length > 120
                || typeof interval.campus !== 'string'
                || !CAMPUSES.includes(interval.campus)) {
                errors['schedule.weekly'] = 'Use valid time intervals and locations.';
                break;
            }
            const startMinutes = Number(interval.start.slice(0, 2)) * 60 + Number(interval.start.slice(3));
            const endMinutes = Number(interval.end.slice(0, 2)) * 60 + Number(interval.end.slice(3));
            if (endMinutes <= startMinutes
                || (endMinutes - startMinutes) % 30 !== 0
                || (row.enabled && !(interval.location.trim() || schedule.location.trim()))
                || (previousIntervalEnd && interval.start < previousIntervalEnd)) {
                errors['schedule.weekly'] = 'Intervals need ordered 30-minute ranges and locations.';
                break;
            }
            previousIntervalEnd = interval.end;
        }
        if (errors['schedule.weekly']) break;
    }

    let previousEnd = '';
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const horizon = new Date(today.getTime() + schedule.weeks * 7 * 24 * 60 * 60 * 1000);
    const firstAllowedDate = today.toISOString().slice(0, 10);
    const lastAllowedDate = horizon.toISOString().slice(0, 10);
    for (let i = 0; i < schedule.exceptions.length; i++) {
        const exception = schedule.exceptions[i];
        let start;
        let end;
        if (typeof exception === 'string') {
            start = exception;
            end = exception;
        } else if (isPlainObject(exception)
            && onlyKeys(exception, ['start', 'end'])
            && typeof exception.start === 'string'
            && typeof exception.end === 'string') {
            start = exception.start;
            end = exception.end;
        } else {
            errors['schedule.exceptions'] = 'Use valid ordered date ranges.';
            break;
        }
        if (!validDate(start)
            || !validDate(end)
            || start > end
            || start < firstAllowedDate
            || end > lastAllowedDate
            || (previousEnd && start <= previousEnd)) {
            errors['schedule.exceptions'] = 'Use valid, ordered, non-overlapping date ranges.';
            break;
        }
        previousEnd = end;
    }
    return Object.keys(errors).length ? errors : null;
}

function emailCheck(body) {
    return checkEmail(body.email) ? null : { email: 'Enter a valid email address.' };
}

function loginCheck(body) {
    const fields = {};
    if (!checkEmail(body.email)) fields.email = 'Enter a valid email address.';
    if (typeof body.password !== 'string' || !body.password || Buffer.byteLength(body.password, 'utf8') > 1024) {
        fields.password = 'Enter a valid password.';
    }
    return Object.keys(fields).length ? fields : null;
}

function registrationCheck(body) {
    const fields = {};
    if (!['student', 'faculty'].includes(body.role)) fields.role = 'Choose a supported account type.';
    if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100) {
        fields.name = 'Enter a name between 2 and 100 characters.';
    }
    if (!checkEmail(body.email)) fields.email = 'Enter a valid email address.';
    if (typeof body.password !== 'string'
        || body.password.length < 8
        || Buffer.byteLength(body.password, 'utf8') > 72) {
        fields.password = 'Use at least 8 characters and no more than 72 UTF-8 bytes.';
    }
    if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== body.password) {
        fields.confirmPassword = 'Passwords must match.';
    }
    if (body.role === 'faculty'
        && (typeof body.department !== 'string' || body.department.trim().length < 2 || body.department.trim().length > 120)) {
        fields.department = 'Enter a department between 2 and 120 characters.';
    }
    if (body.role === 'student' && body.department !== undefined && body.department !== '') {
        fields.department = 'Department is only available for faculty accounts.';
    }
    return Object.keys(fields).length ? fields : null;
}

function appointmentCheck(body, allowDescription) {
    const fields = {};
    if (typeof body.slotId !== 'string' || !ID_PATTERN.test(body.slotId)) fields.slotId = 'Select a valid consultation slot.';
    if (typeof body.subject !== 'string' || body.subject.trim().length < 1 || body.subject.trim().length > 120) {
        fields.subject = 'Enter a subject between 1 and 120 characters.';
    }
    if (typeof body.topic !== 'string' || body.topic.trim().length < 1 || body.topic.trim().length > 160) {
        fields.topic = 'Enter a topic between 1 and 160 characters.';
    }
    if (allowDescription && body.description !== undefined
        && (typeof body.description !== 'string' || body.description.length > 1000)) {
        fields.description = 'Description must be no more than 1000 characters.';
    }
    return Object.keys(fields).length ? fields : null;
}

function slotCheck(body) {
    const fields = {};
    if (!validDate(body.date)) fields.date = 'Enter a valid calendar date.';
    if (typeof body.start !== 'string' || !TIME_PATTERN.test(body.start)) fields.start = 'Enter a valid start time.';
    if (typeof body.end !== 'string' || !TIME_PATTERN.test(body.end)) fields.end = 'Enter a valid end time.';
    if (!['in-person', 'online'].includes(body.mode)) fields.mode = 'Choose a valid consultation mode.';
    if (typeof body.location !== 'string' || !body.location.trim() || body.location.length > 120) {
        fields.location = 'Enter meeting details no longer than 120 characters.';
    }
    if (body.mode === 'in-person' && !['Manila', 'Laguna'].includes(body.campus)) {
        fields.campus = 'Choose a valid campus for an in-person consultation.';
    } else if (body.campus !== undefined
        && (typeof body.campus !== 'string' || !CAMPUSES.includes(body.campus))) {
        fields.campus = 'Choose a valid campus.';
    }
    return Object.keys(fields).length ? fields : null;
}

function statusCheck(body) {
    return ['confirmed', 'declined', 'completed', 'cancelled'].includes(body.status)
        ? null
        : { status: 'Choose a valid consultation status.' };
}

function consultationStatusQueryCheck(query) {
    return query.status && !STATUSES.includes(query.status)
        ? { status: 'Choose a valid consultation status.' }
        : null;
}

function appointmentStatusQueryCheck(query) {
    return query.status && !STATUSES.includes(query.status)
        ? { status: 'Choose a valid appointment status.' }
        : null;
}

function termQueryCheck(query) {
    return query.term && !/^Term [1-3], AY \d{4}[–-]\d{4}$/.test(query.term)
        ? { term: 'Choose a valid academic term.' }
        : null;
}

function slotIdQueryCheck(query) {
    return ID_PATTERN.test(query.slotId)
        ? null
        : { slotId: 'Select a valid consultation slot.' };
}

function appointmentCreateCheck(body) {
    return appointmentCheck(body, true);
}

function topicUpdateCheck(body) {
    const fields = {};
    if (typeof body.subject !== 'string' || !body.subject.trim()) fields.subject = 'Enter a subject.';
    if (typeof body.topic !== 'string' || !body.topic.trim()) fields.topic = 'Enter a topic.';
    return Object.keys(fields).length ? fields : null;
}

function scheduleBodyCheck(body) {
    return validateSchedule(body.schedule);
}

module.exports = {
    validateQuery: validateQuery,
    validateBody: validateBody,
    validateIdParam: validateIdParam,
    withValidation: withValidation,
    checkEmail: checkEmail,
    emailCheck: emailCheck,
    loginCheck: loginCheck,
    registrationCheck: registrationCheck,
    appointmentCheck: appointmentCheck,
    slotCheck: slotCheck,
    statusCheck: statusCheck,
    consultationStatusQueryCheck: consultationStatusQueryCheck,
    appointmentStatusQueryCheck: appointmentStatusQueryCheck,
    termQueryCheck: termQueryCheck,
    slotIdQueryCheck: slotIdQueryCheck,
    appointmentCreateCheck: appointmentCreateCheck,
    topicUpdateCheck: topicUpdateCheck,
    scheduleBodyCheck: scheduleBodyCheck
};
