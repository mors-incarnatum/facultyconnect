const schemaConstants = require('../../models/schemaConstants.js');
const schedulePolicy = require('../../../shared/schedulePolicy.mjs');
const primitives = require('./primitives.js');

const DAYS = schemaConstants.DAYS;
const CAMPUSES = schemaConstants.OPTIONAL_CAMPUSES;
const SCHEDULE_CAMPUSES = schemaConstants.CAMPUSES;
const SCHEDULE_KEYS = ['weekly', 'exceptions', 'weeks', 'location', 'campus'];
const ROW_KEYS = ['day', 'enabled', 'intervals'];
const INTERVAL_KEYS = ['start', 'end', 'location', 'campus'];
const EXCEPTION_KEYS = ['start', 'end'];

const DAY_VALIDATION_MESSAGES = {
    tooManyIntervals: `Each weekday can include at most ${schedulePolicy.MAX_INTERVALS_PER_DAY} intervals. Remove extra intervals before publishing.`,
    missingIntervals: 'Each enabled weekday needs at least one interval.',
    invalidInterval: 'Use positive time ranges in 30-minute increments.',
    missingLocation: 'Enter a location for each interval or set the schedule location.',
    overlap: 'Intervals must not overlap.',
    outOfOrder: 'Enter intervals in chronological order.'
};

function hasValidScheduleSettings(schedule) {
    if (!schedulePolicy.SCHEDULE_WEEKS.includes(schedule.weeks)) {
        return false;
    }
    if (typeof schedule.location !== 'string' || schedule.location.length > 120) {
        return false;
    }
    return typeof schedule.campus === 'string' && CAMPUSES.includes(schedule.campus);
}

function hasValidScheduleEnvelope(schedule) {
    if (!primitives.isPlainObject(schedule) || !primitives.onlyKeys(schedule, SCHEDULE_KEYS)) {
        return false;
    }
    if (!Array.isArray(schedule.weekly) || !Array.isArray(schedule.exceptions)) {
        return false;
    }
    if (!hasValidScheduleSettings(schedule)) {
        return false;
    }
    return schedulePolicy.hasCompleteScheduleWeek(schedule.weekly);
}

function resolveIntervalCampus(interval, defaultCampus) {
    let rawCampus = '';
    if (interval && typeof interval.campus === 'string') {
        rawCampus = interval.campus.trim();
    }
    return rawCampus || defaultCampus.trim();
}

function isRowCampusMissing(row, defaultCampus) {
    if (!row || !row.enabled) {
        return false;
    }
    if (!Array.isArray(row.intervals)) {
        return false;
    }
    return row.intervals.some(function (interval) {
        return !SCHEDULE_CAMPUSES.includes(resolveIntervalCampus(interval, defaultCampus));
    });
}

function hasMissingScheduleCampus(schedule) {
    return schedule.weekly.some(function (row) {
        return isRowCampusMissing(row, schedule.campus);
    });
}

function isValidScheduleRowShape(row, seenDays) {
    if (!primitives.isPlainObject(row) || !primitives.onlyKeys(row, ROW_KEYS)) {
        return false;
    }
    if (!DAYS.includes(row.day) || seenDays.has(row.day)) {
        return false;
    }
    return typeof row.enabled === 'boolean' && Array.isArray(row.intervals);
}

function hasValidIntervalTimes(interval) {
    return schedulePolicy.isValidTime(interval.start) && schedulePolicy.isValidTime(interval.end);
}

function hasValidIntervalMeta(interval) {
    if (typeof interval.location !== 'string' || interval.location.length > 120) {
        return false;
    }
    return typeof interval.campus === 'string' && CAMPUSES.includes(interval.campus);
}

function isValidIntervalShape(interval) {
    if (!primitives.isPlainObject(interval) || !primitives.onlyKeys(interval, INTERVAL_KEYS)) {
        return false;
    }
    return hasValidIntervalTimes(interval) && hasValidIntervalMeta(interval);
}

function validateScheduleRow(row, defaultLocation) {
    if (!row.intervals.every(isValidIntervalShape)) {
        return 'Use valid time intervals and locations.';
    }
    const dayError = schedulePolicy.validateScheduleDay(row, {
        resolveLocation: function (interval) {
            return interval.location.trim() || defaultLocation.trim();
        }
    });
    if (!dayError) {
        return '';
    }
    return DAY_VALIDATION_MESSAGES[dayError.code] || 'Use valid weekly availability intervals.';
}

function validateWeeklyRows(schedule) {
    const seenDays = new Set();
    for (let i = 0; i < schedule.weekly.length; i++) {
        const row = schedule.weekly[i];
        if (!isValidScheduleRowShape(row, seenDays)) {
            return 'Use unique weekdays and valid availability rows.';
        }
        seenDays.add(row.day);
        const rowError = validateScheduleRow(row, schedule.location);
        if (rowError) {
            return rowError;
        }
    }
    return '';
}

function isValidExceptionShape(exception) {
    if (typeof exception === 'string') {
        return true;
    }
    if (!primitives.isPlainObject(exception) || !primitives.onlyKeys(exception, EXCEPTION_KEYS)) {
        return false;
    }
    return typeof exception.start === 'string' && typeof exception.end === 'string';
}

function validateExceptions(exceptions) {
    for (let i = 0; i < exceptions.length; i++) {
        const exception = exceptions[i];
        if (!isValidExceptionShape(exception) || !schedulePolicy.isValidException(exception)) {
            return 'Use valid exception date ranges.';
        }
    }
    return '';
}

function validateScheduleLimits(schedule) {
    if (schedule.exceptions.length > schedulePolicy.MAX_EXCEPTIONS) {
        return {
            'schedule.exceptions': `A schedule can include at most ${schedulePolicy.MAX_EXCEPTIONS} exception ranges. Remove extra ranges before publishing.`
        };
    }
    if (hasMissingScheduleCampus(schedule)) {
        return { 'schedule.weekly': 'Choose a campus before publishing weekly time slots.' };
    }
    return null;
}

function validateSchedule(schedule) {
    if (!hasValidScheduleEnvelope(schedule)) {
        return { schedule: 'Use a valid weekly schedule.' };
    }
    const limitError = validateScheduleLimits(schedule);
    if (limitError) {
        return limitError;
    }
    const errors = {};
    const weeklyError = validateWeeklyRows(schedule);
    if (weeklyError) {
        errors['schedule.weekly'] = weeklyError;
    }
    const exceptionError = validateExceptions(schedule.exceptions);
    if (exceptionError) {
        errors['schedule.exceptions'] = exceptionError;
    }
    if (Object.keys(errors).length) {
        return errors;
    }
    return null;
}

function scheduleBodyCheck(body) {
    return validateSchedule(body.schedule);
}

function toMinutes(time) {
    return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

function validateSlotTimes(body, fields) {
    const startValid = schedulePolicy.isValidTime(body.start);
    const endValid = schedulePolicy.isValidTime(body.end);
    if (!startValid) {
        fields.start = 'Enter a valid start time.';
    }
    if (!endValid) {
        fields.end = 'Enter a valid end time.';
    }
    if (startValid && endValid) {
        const diff = toMinutes(body.end) - toMinutes(body.start);
        if (diff !== 30) {
            fields.end = 'Choose an end time 30 minutes after the start time.';
        }
    }
}

function validateOnlineSlotCampus(campus) {
    if (campus === undefined || campus === '') {
        return '';
    }
    return 'Online consultations do not use a campus.';
}

function validateFallbackSlotCampus(campus) {
    if (campus === undefined) {
        return '';
    }
    if (typeof campus === 'string' && CAMPUSES.includes(campus)) {
        return '';
    }
    return 'Choose a valid campus.';
}

function validateSlotCampus(body) {
    if (body.mode === 'in-person') {
        if (SCHEDULE_CAMPUSES.includes(body.campus)) {
            return '';
        }
        return 'Choose a valid campus for an in-person consultation.';
    }
    if (body.mode === 'online') {
        return validateOnlineSlotCampus(body.campus);
    }
    return validateFallbackSlotCampus(body.campus);
}

function validateSlotFields(body, fields) {
    if (!primitives.validDate(body.date)) {
        fields.date = 'Enter a valid calendar date.';
    }
    validateSlotTimes(body, fields);
    if (!['in-person', 'online'].includes(body.mode)) {
        fields.mode = 'Choose a valid consultation mode.';
    }
    if (!primitives.isNonEmptyText(body.location) || body.location.length > 120) {
        fields.location = 'Enter meeting details no longer than 120 characters.';
    }
    const campusError = validateSlotCampus(body);
    if (campusError) {
        fields.campus = campusError;
    }
}

function slotCheck(body) {
    const fields = {};
    validateSlotFields(body, fields);
    if (Object.keys(fields).length) {
        return fields;
    }
    return null;
}

module.exports = {
    validateSchedule: validateSchedule,
    scheduleBodyCheck: scheduleBodyCheck,
    slotCheck: slotCheck
};
