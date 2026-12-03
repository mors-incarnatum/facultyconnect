import { CAMPUS_OPTIONS, intervalsOf, validateWeeklyHours, isValidException } from '../../utils/presentation.js';
import { isCalendarDate } from '../../utils/validation.js';
import { MAX_EXCEPTIONS } from '../../../../shared/schedulePolicy.mjs';
import { exceptionKey, normalizeException } from './components/ExceptionManager.jsx';

function toStringOrEmpty(value) {
    if (typeof value === 'string') {
        return value;
    }
    return '';
}

export function sortExceptions(exceptions) {
    return (exceptions || []).map(normalizeException).sort(function (left, right) {
        const leftStart = toStringOrEmpty(left.start);
        const rightStart = toStringOrEmpty(right.start);
        const leftEnd = toStringOrEmpty(left.end);
        const rightEnd = toStringOrEmpty(right.end);
        return leftStart.localeCompare(rightStart) || leftEnd.localeCompare(rightEnd);
    });
}

export function validateExceptionAddition({ date, endDate, exceptions, isValidRange, horizonText }) {
    if (!isValidRange(date, endDate)) return `Choose an exception range within the next ${horizonText}.`;
    const candidateKey = `${date}-${endDate}`;
    if ((exceptions || []).some(function (item) { return exceptionKey(item) === candidateKey; })) {
        return 'That exception range is already listed.';
    }
    const overlaps = (exceptions || []).some(function (item) {
        const range = normalizeException(item);
        return date <= range.end && endDate >= range.start;
    });
    if (overlaps) return 'Exception date ranges cannot overlap.';
    if ((exceptions || []).length >= MAX_EXCEPTIONS) {
        return `A schedule may contain no more than ${MAX_EXCEPTIONS} date exceptions.`;
    }
    return '';
}

function hasInvalidNestedSchedule(weekly, defaultLocation, defaultCampus) {
    return weekly.some(function (row) {
        return intervalsOf(row).some(function (interval) {
            return isInvalidInterval(interval, row, defaultLocation, defaultCampus);
        });
    });
}

function isInvalidInterval(interval, row, defaultLocation, defaultCampus) {
    const location = interval.location || row.location || defaultLocation || '';
    const campus = interval.campus || row.campus || defaultCampus || 'Manila';
    return isInvalidLocation(location) || isInvalidCampus(campus);
}

function isInvalidLocation(location) {
    return typeof location !== 'string' || location.length > 120;
}

function isInvalidCampus(campus) {
    return typeof campus !== 'string' || !CAMPUS_OPTIONS.includes(campus);
}

function validateWeeklyHoursDraft(errors, draft, defaultLocation, defaultCampus) {
    const weeklyError = validateWeeklyHours(draft.weekly, defaultLocation);
    if (weeklyError) errors.weekly = weeklyError;
    if (hasInvalidNestedSchedule(draft.weekly, defaultLocation, defaultCampus)) {
        errors.weekly = 'Check each day, meeting location (120 characters maximum), and campus.';
    }
}

function validatePublicationPeriod(errors, weeks) {
    const allowedWeeks = [1, 2, 3, 4, 6, 8, 12, 16];
    if (!allowedWeeks.includes(Number(weeks))) errors.weeks = 'Choose a supported schedule period.';
}

function isInvalidExceptionItem(item) {
    if (!isValidException(item)) {
        return true;
    }
    const range = normalizeException(item);
    if (!isCalendarDate(range.start)) {
        return true;
    }
    return !isCalendarDate(range.end);
}

function validateExceptions(errors, exceptions) {
    if ((exceptions || []).length > MAX_EXCEPTIONS) {
        errors.exceptions = `A schedule may contain no more than ${MAX_EXCEPTIONS} date exceptions.`;
    }
    const sortedExceptions = sortExceptions(exceptions);
    const hasInvalidException = sortedExceptions.some(isInvalidExceptionItem);
    if (hasInvalidException) errors.exceptions = 'Check the exception date ranges and try again.';
    return sortedExceptions;
}

export function validateWeeklyDraft(draft, defaultLocation, defaultCampus) {
    const errors = {};
    validateWeeklyHoursDraft(errors, draft, defaultLocation, defaultCampus);
    validatePublicationPeriod(errors, draft.weeks);
    const sortedExceptions = validateExceptions(errors, draft.exceptions);
    return { errors, sortedExceptions };
}
