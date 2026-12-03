const schemaConstants = require('../models/schemaConstants.js');
const schedulePolicy = require('../../shared/schedulePolicy.mjs');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');
const appointmentPolicy = require('../../shared/appointmentPolicy.mjs');
const DAYS = schemaConstants.DAYS;
const CAMPUSES = schemaConstants.OPTIONAL_CAMPUSES;
const SCHEDULE_WEEKS = [1, 2, 3, 4, 6, 8, 12, 16];
const STATUSES = schemaConstants.APPOINTMENT_STATUSES;
const EMAIL_PATTERN = /^(?=.{3,254}$)(?!.*[\x00-\x20\x7f])(?:[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*)@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const DATE_PATTERN = schemaConstants.DATE_REGEX;
const TIME_PATTERN = schemaConstants.TIME_REGEX;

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
            if (limit === undefined) {
                fields[key] = 'This value is not supported.';
                return;
            }
            if (value === null && !required.includes(key) && typeof limit === 'number') {
                return;
            }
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
        return sendInvalid(res, { id: 'Use a valid ID.' });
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
        && EMAIL_PATTERN.test(email);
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
        || schedule.weekly.length > 7) {
        return { schedule: 'Use a valid weekly schedule.' };
    }
    if (schedule.exceptions.length > schedulePolicy.MAX_EXCEPTIONS) {
        return {
            'schedule.exceptions': `A schedule can include at most ${schedulePolicy.MAX_EXCEPTIONS} exception ranges. Remove extra ranges before publishing.`
        };
    }

    const campusMissing = schedule.weekly.some(function (row) {
        return row && row.enabled && Array.isArray(row.intervals) && row.intervals.some(function (interval) {
            const campus = interval && typeof interval.campus === 'string' && interval.campus.trim()
                ? interval.campus.trim()
                : schedule.campus.trim();
            return !['Manila', 'Laguna'].includes(campus);
        });
    });
    if (campusMissing) {
        return { 'schedule.weekly': 'Choose a campus before publishing weekly time slots.' };
    }

    const seenDays = new Set();
    for (let i = 0; i < schedule.weekly.length; i++) {
        const row = schedule.weekly[i];
        if (!isPlainObject(row)
            || !onlyKeys(row, ['day', 'enabled', 'intervals'])
            || !DAYS.includes(row.day)
            || seenDays.has(row.day)
            || typeof row.enabled !== 'boolean'
            || !Array.isArray(row.intervals)) {
            errors['schedule.weekly'] = 'Use unique weekdays and valid availability rows.';
            break;
        }
        seenDays.add(row.day);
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
        }
        if (errors['schedule.weekly']) break;

        const dayError = schedulePolicy.validateScheduleDay(row, {
            resolveLocation: function (interval) {
                return interval.location.trim() || schedule.location.trim();
            }
        });
        if (dayError) {
            const messages = {
                tooManyIntervals: `Each weekday can include at most ${schedulePolicy.MAX_INTERVALS_PER_DAY} intervals. Remove extra intervals before publishing.`,
                missingIntervals: 'Each enabled weekday needs at least one interval.',
                invalidInterval: 'Use positive time ranges in 30-minute increments.',
                missingLocation: 'Enter a location for each interval or set the schedule location.',
                overlap: 'Intervals must not overlap.',
                outOfOrder: 'Enter intervals in chronological order.'
            };
            errors['schedule.weekly'] = messages[dayError.code] || 'Use valid weekly availability intervals.';
            break;
        }
    }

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
            errors['schedule.exceptions'] = 'Use valid exception date ranges.';
            break;
        }
        if (!validDate(start) || !validDate(end) || start > end) {
            errors['schedule.exceptions'] = 'Use valid exception date ranges.';
            break;
        }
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

function validateSectionIds(sectionIds) {
    if (!Array.isArray(sectionIds) || sectionIds.length > classPolicy.MAX_CLASS_ROWS
        || sectionIds.some(function (id) { return typeof id !== 'string' || !ID_PATTERN.test(id); })) {
        return 'Use valid course section IDs.';
    }
    return null;
}

function registrationCheck(body) {
    const fields = {};
    if (!['student', 'faculty'].includes(body.role)) fields.role = 'Choose a supported account type.';
    if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100) {
        fields.name = 'Enter a name between 2 and 100 characters.';
    }
    if (!checkEmail(body.email)) fields.email = 'Enter a valid email address.';
    if (typeof body.password !== 'string' || body.password.length < 8) {
        fields.password = 'Use at least 8 characters.';
    } else if (Buffer.byteLength(body.password, 'utf8') > 72) {
        fields.password = 'Password is too long. Use a shorter password.';
    }
    if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== body.password) {
        fields.confirmPassword = 'Passwords must match.';
    }
    if (body.role === 'faculty') {
        if (typeof body.department !== 'string' || !classPolicy.DEPARTMENTS.includes(body.department.trim())) {
            fields.department = 'Choose a valid department.';
        }
        if (body.campus !== undefined && body.campus !== '' && (typeof body.campus !== 'string' || !classPolicy.CAMPUSES.includes(body.campus.trim()))) {
            fields.campus = 'Choose Manila or Laguna.';
        }
        if (body.program !== undefined && body.program !== '') {
            fields.program = 'Program is only available for student accounts.';
        }
        if (body.yearLevel !== undefined && body.yearLevel !== '') {
            fields.yearLevel = 'Year level is only available for student accounts.';
        }
        if (body.sectionIds !== undefined) {
            fields.sectionIds = 'Course section selection is only available for student accounts.';
        }
        if (body.preservedSectionIds !== undefined) {
            fields.preservedSectionIds = 'preservedSectionIds is no longer supported.';
        }
        if (body.classes !== undefined) {
            const classError = classPolicy.validateClassRows(body.classes);
            if (classError) {
                fields.classes = classError;
            }
        }
    }
    if (body.role === 'student') {
        if (body.department !== undefined && body.department !== '') {
            fields.department = 'Department is only available for faculty accounts.';
        }
        if (body.campus !== undefined && body.campus !== '') {
            fields.campus = 'Campus is only available for faculty accounts.';
        }
        if (body.classes !== undefined) {
            fields.classes = 'Class row creation is only available for faculty accounts.';
        }
        if (body.preservedSectionIds !== undefined) {
            fields.preservedSectionIds = 'preservedSectionIds is no longer supported.';
        }
        if (body.program !== undefined && (typeof body.program !== 'string' || body.program.trim().length > 120)) {
            fields.program = 'Enter a program name of 120 characters or fewer.';
        }
        if (body.yearLevel !== undefined && body.yearLevel !== '' && (typeof body.yearLevel !== 'string' || !classPolicy.YEAR_LEVELS.includes(body.yearLevel.trim()))) {
            fields.yearLevel = 'Choose a valid year level.';
        }
        if (body.sectionIds !== undefined) {
            const sectionError = validateSectionIds(body.sectionIds);
            if (sectionError) {
                fields.sectionIds = sectionError;
            }
        }
    }
    return Object.keys(fields).length ? fields : null;
}

function isAllowedAvatarValue(value) {
    if (value === undefined || value === '') return true;
    if (typeof value !== 'string') return false;
    if (classPolicy.AVATAR_PRESETS.includes(value)) return true;
    return /^\/avatars\/[A-Za-z0-9._-]+$/.test(value);
}

function profileUpdateCheck(role) {
    return function (body) {
        const fields = {};
        if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100) {
            fields.name = 'Enter a name between 2 and 100 characters.';
        }
        if (body.pronouns !== undefined && (typeof body.pronouns !== 'string' || body.pronouns.trim().length > 40)) {
            fields.pronouns = 'Pronouns must be 40 characters or fewer.';
        }
        if (!isAllowedAvatarValue(body.avatar)) {
            fields.avatar = 'Choose a valid avatar option.';
        }
        if (role === 'faculty') {
            if (body.offersGeneralConsultations !== undefined && typeof body.offersGeneralConsultations !== 'boolean') {
                fields.offersGeneralConsultations = 'Choose whether to offer general consultations.';
            }
            if (body.office !== undefined && (typeof body.office !== 'string' || body.office.trim().length > 120)) {
                fields.office = 'Office location must be 120 characters or fewer.';
            }
            if (body.bio !== undefined && (typeof body.bio !== 'string' || body.bio.trim().length > 600)) {
                fields.bio = 'Bio must be 600 characters or fewer.';
            }
            if (body.education !== undefined && (typeof body.education !== 'string' || body.education.trim().length > 240)) {
                fields.education = 'Education must be 240 characters or fewer.';
            }
            if (body.motto !== undefined && (typeof body.motto !== 'string' || body.motto.trim().length > 200)) {
                fields.motto = 'Motto must be 200 characters or fewer.';
            }
            if (body.consultationStyle !== undefined && (typeof body.consultationStyle !== 'string' || body.consultationStyle.trim().length > 240)) {
                fields.consultationStyle = 'Consultation style must be 240 characters or fewer.';
            }
            if (body.consultationTip !== undefined && (typeof body.consultationTip !== 'string' || body.consultationTip.trim().length > 400)) {
                fields.consultationTip = 'Consultation tip must be 400 characters or fewer.';
            }
            if (body.specialties !== undefined) {
                if (!Array.isArray(body.specialties) || body.specialties.length > 12
                    || body.specialties.some(function (item) { return typeof item !== 'string' || !item.trim() || item.trim().length > 60; })) {
                    fields.specialties = 'Enter up to 12 specialties, each 60 characters or fewer.';
                }
            }
        }
        return Object.keys(fields).length ? fields : null;
    };
}

function academicUpdateCheck(role) {
    return function (body) {
        const fields = {};
        if (role === 'student') {
            if (body.program !== undefined && (typeof body.program !== 'string' || body.program.trim().length > 120)) {
                fields.program = 'Enter a program name of 120 characters or fewer.';
            }
            if (body.yearLevel !== undefined && body.yearLevel !== ''
                && (typeof body.yearLevel !== 'string' || !classPolicy.YEAR_LEVELS.includes(body.yearLevel.trim()))) {
                fields.yearLevel = 'Choose a valid year level.';
            }
            if (body.classes !== undefined) {
                fields.classes = 'Class row creation is only available for faculty accounts.';
            }
            if (body.preservedSectionIds !== undefined) {
                fields.preservedSectionIds = 'preservedSectionIds is no longer supported.';
            }
            if (body.sectionIds !== undefined) {
                const sectionError = validateSectionIds(body.sectionIds);
                if (sectionError) {
                    fields.sectionIds = sectionError;
                }
            }
        } else if (role === 'faculty') {
            if (typeof body.department !== 'string' || !classPolicy.DEPARTMENTS.includes(body.department.trim())) {
                fields.department = 'Choose a valid department.';
            }
            if (typeof body.campus !== 'string' || !classPolicy.CAMPUSES.includes(body.campus.trim())) {
                fields.campus = 'Choose Manila or Laguna.';
            }
            if (body.sectionIds !== undefined) {
                fields.sectionIds = 'Course section selection is only available for student accounts.';
            }
            if (body.preservedSectionIds !== undefined) {
                fields.preservedSectionIds = 'preservedSectionIds is no longer supported.';
            }
            if (body.classes !== undefined) {
                const classError = classPolicy.validateClassRows(body.classes);
                if (classError) {
                    fields.classes = classError;
                }
            }
        }
        return Object.keys(fields).length ? fields : null;
    };
}

function passwordChangeCheck(body) {
    const fields = {};
    if (typeof body.currentPassword !== 'string' || !body.currentPassword || Buffer.byteLength(body.currentPassword, 'utf8') > 1024) {
        fields.currentPassword = 'Enter your current password.';
    }
    if (typeof body.newPassword !== 'string' || body.newPassword.length < 8) {
        fields.newPassword = 'Use at least 8 characters for your new password.';
    } else if (Buffer.byteLength(body.newPassword, 'utf8') > 72) {
        fields.newPassword = 'New password is too long. Use a shorter password.';
    } else if (typeof body.currentPassword === 'string' && body.newPassword === body.currentPassword) {
        fields.newPassword = 'Choose a new password different from your current password.';
    }
    if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== body.newPassword) {
        fields.confirmPassword = 'Passwords must match.';
    }
    return Object.keys(fields).length ? fields : null;
}

function appointmentCreateCheck(body) {
    const fields = {};
    if (typeof body.slotId !== 'string' || !ID_PATTERN.test(body.slotId)) fields.slotId = 'Select a valid consultation slot.';
    if (!['course-specific', 'general'].includes(body.consultationType)) {
        fields.consultationType = 'Choose a valid consultation type.';
    }
    if (body.consultationType === 'course-specific'
        && (typeof body.courseSectionId !== 'string' || !ID_PATTERN.test(body.courseSectionId))) {
        fields.courseSectionId = 'Choose one of your enrolled courses.';
    }
    if (body.consultationType === 'general'
        && (typeof body.courseSectionId !== 'undefined' && body.courseSectionId !== '')) {
        fields.courseSectionId = 'General consultations cannot include a course section.';
    }
    if (body.consultationType === 'general' && (typeof body.subject !== 'string' || body.subject.trim().length < 1 || body.subject.trim().length > 120)) {
        fields.subject = 'Enter a subject or course.';
    }
    if (typeof body.topic !== 'string' || body.topic.trim().length < 1 || body.topic.trim().length > 160) {
        fields.topic = 'Enter a topic between 1 and 160 characters.';
    }
    if (body.description != null
        && (typeof body.description !== 'string' || body.description.length > 1000)) {
        fields.description = 'Preparation notes must be no more than 1000 characters.';
    }
    return Object.keys(fields).length ? fields : null;
}

function slotCheck(body) {
    const fields = {};
    if (!validDate(body.date)) fields.date = 'Enter a valid calendar date.';
    if (typeof body.start !== 'string' || !TIME_PATTERN.test(body.start)) fields.start = 'Enter a valid start time.';
    if (typeof body.end !== 'string' || !TIME_PATTERN.test(body.end)) fields.end = 'Enter a valid end time.';
    if (typeof body.start === 'string' && TIME_PATTERN.test(body.start)
        && typeof body.end === 'string' && TIME_PATTERN.test(body.end)) {
        const startMinutes = Number(body.start.slice(0, 2)) * 60 + Number(body.start.slice(3));
        const endMinutes = Number(body.end.slice(0, 2)) * 60 + Number(body.end.slice(3));
        if (endMinutes <= startMinutes || endMinutes - startMinutes !== 30) {
            fields.end = 'Choose an end time 30 minutes after the start time.';
        }
    }
    if (!['in-person', 'online'].includes(body.mode)) fields.mode = 'Choose a valid consultation mode.';
    if (typeof body.location !== 'string' || !body.location.trim() || body.location.length > 120) {
        fields.location = 'Enter meeting details no longer than 120 characters.';
    }
    if (body.mode === 'in-person' && !['Manila', 'Laguna'].includes(body.campus)) {
        fields.campus = 'Choose a valid campus for an in-person consultation.';
    } else if (body.mode === 'online' && body.campus !== undefined && body.campus !== '') {
        fields.campus = 'Online consultations do not use a campus.';
    } else if (body.campus !== undefined
        && (typeof body.campus !== 'string' || !CAMPUSES.includes(body.campus))) {
        fields.campus = 'Choose a valid campus.';
    }
    return Object.keys(fields).length ? fields : null;
}

function statusCheck(body) {
    return appointmentPolicy.FACULTY_TRANSITION_TARGETS.includes(body.status)
        ? null
        : { status: 'Choose a valid consultation status.' };
}

function statusQueryCheck(query) {
    return query.status && !STATUSES.includes(query.status)
        ? { status: 'Choose a valid consultation status.' }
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

function topicUpdateCheck(body) {
    const fields = {};
    if (body.subject !== undefined && (typeof body.subject !== 'string' || !body.subject.trim() || body.subject.trim().length > 120)) fields.subject = 'Enter a subject or course.';
    if (typeof body.topic !== 'string' || !body.topic.trim() || body.topic.trim().length > 160) {
        fields.topic = 'Enter a topic no longer than 160 characters.';
    }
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
    profileUpdateCheck: profileUpdateCheck,
    academicUpdateCheck: academicUpdateCheck,
    passwordChangeCheck: passwordChangeCheck,
    slotCheck: slotCheck,
    statusCheck: statusCheck,
    statusQueryCheck: statusQueryCheck,
    termQueryCheck: termQueryCheck,
    slotIdQueryCheck: slotIdQueryCheck,
    appointmentCreateCheck: appointmentCreateCheck,
    topicUpdateCheck: topicUpdateCheck,
    scheduleBodyCheck: scheduleBodyCheck
};
