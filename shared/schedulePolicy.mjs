// Shared weekly schedule limits, validation, and pure helpers used by the browser and server.
export const MAX_INTERVALS_PER_DAY = 12;
export const MAX_EXCEPTIONS = 100;
export const SCHEDULE_WEEKDAYS = Object.freeze(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
export const SCHEDULE_WEEKS = Object.freeze([1, 2, 3, 4, 6, 8, 12, 16]);

const SLOT_CAMPUSES = Object.freeze(['Manila', 'Laguna']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const DAY_VALIDATION_MESSAGES = Object.freeze({
    tooManyIntervals: `use no more than ${MAX_INTERVALS_PER_DAY} intervals.`,
    missingIntervals: 'add at least one interval.',
    invalidInterval: 'choose a time range in 30-minute intervals.',
    missingLocation: 'enter a room or location for each time slot.',
    overlap: 'intervals must not overlap.',
    outOfOrder: 'arrange intervals chronologically without overlap.',
});

function trimText(value) {
    if (typeof value !== 'string') {
        return '';
    }
    return value.trim();
}

function minutes(value) {
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

export function isValidTime(value) {
    return typeof value === 'string' && TIME_PATTERN.test(value);
}

export function isValidCalendarDate(value) {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
        return false;
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function resolveDefaultLocationAndCampus(defaultLocation, secondArg) {
    const manilaLocation = trimText(defaultLocation);
    if (!secondArg || SLOT_CAMPUSES.includes(secondArg)) {
        let primaryCampus = 'Manila';
        if (secondArg === 'Laguna') {
            primaryCampus = 'Laguna';
        }
        return {
            manilaLocation,
            lagunaLocation: manilaLocation,
            primaryCampus,
        };
    }
    return {
        manilaLocation,
        lagunaLocation: trimText(secondArg) || manilaLocation,
        primaryCampus: 'Manila',
    };
}

function buildDefaultDayRow(spec) {
    return {
        day: spec.day,
        enabled: spec.enabled,
        intervals: [{
            start: spec.start,
            end: spec.end,
            location: spec.location,
            campus: spec.campus,
        }],
    };
}

export function defaultWeeklyHours(defaultLocation, secondArg) {
    const { manilaLocation, lagunaLocation, primaryCampus } = resolveDefaultLocationAndCampus(
        defaultLocation,
        secondArg
    );
    return [
        buildDefaultDayRow({ day: 'Monday', enabled: true, start: '13:00', end: '15:00', location: manilaLocation, campus: primaryCampus }),
        buildDefaultDayRow({ day: 'Tuesday', enabled: true, start: '13:00', end: '15:00', location: lagunaLocation, campus: 'Laguna' }),
        buildDefaultDayRow({ day: 'Wednesday', enabled: false, start: '13:00', end: '15:00', location: manilaLocation, campus: primaryCampus }),
        buildDefaultDayRow({ day: 'Thursday', enabled: true, start: '10:00', end: '12:00', location: manilaLocation, campus: primaryCampus }),
        buildDefaultDayRow({ day: 'Friday', enabled: true, start: '09:00', end: '11:00', location: lagunaLocation, campus: 'Laguna' }),
    ];
}

function mapInterval(item, rowLocation, rowCampus) {
    if (!item) {
        return {
            start: undefined,
            end: undefined,
            location: rowLocation,
            campus: rowCampus,
        };
    }
    let location = rowLocation;
    if (typeof item.location === 'string') {
        location = item.location;
    }
    let campus = rowCampus;
    if (trimText(item.campus)) {
        campus = item.campus;
    }
    return {
        start: item.start,
        end: item.end,
        location,
        campus,
    };
}

export function intervalsOf(row) {
    if (!row) {
        return [];
    }
    let rowLoc = '';
    if (typeof row.location === 'string') {
        rowLoc = row.location;
    }
    let rowCampus = '';
    if (typeof row.campus === 'string') {
        rowCampus = row.campus;
    }
    if (Array.isArray(row.intervals)) {
        return row.intervals.map((item) => mapInterval(item, rowLoc, rowCampus));
    }
    return [{ start: row.start, end: row.end, location: rowLoc, campus: rowCampus }];
}

function resolveFallbackText(values) {
    for (const value of values) {
        const trimmed = trimText(value);
        if (trimmed) {
            return trimmed;
        }
    }
    return '';
}

export function resolveIntervalLocation(interval, row, fallbackLocation) {
    return resolveFallbackText([
        interval && interval.location,
        row && row.location,
        fallbackLocation,
    ]);
}

export function resolveIntervalCampus(interval, row, fallbackCampus) {
    return resolveFallbackText([
        interval && interval.campus,
        row && row.campus,
        fallbackCampus,
    ]);
}

export function slotsOverlap(a, b) {
    if (!a || !b) {
        return false;
    }
    if (a.facultyId !== b.facultyId || a.date !== b.date) {
        return false;
    }
    return a.start < b.end && b.start < a.end;
}

export function hasSlotOverlap(candidate, slots, ignoredId) {
    return (slots || []).some((existing) => existing && existing.id !== ignoredId && slotsOverlap(existing, candidate));
}

function hasValidSlotDateTime(slot) {
    if (!slot || typeof slot.date !== 'string') {
        return false;
    }
    if (!DATE_PATTERN.test(slot.date)) {
        return false;
    }
    return isValidTime(slot.start) && isValidTime(slot.end);
}

function hasValidCampusForMode(slot) {
    if (slot.mode !== 'in-person') {
        return true;
    }
    return SLOT_CAMPUSES.includes(slot.campus);
}

function slotValidationChecks(slot, slots, ignoredId) {
    return [
        [!isValidCalendarDate(slot.date), 'Enter a valid calendar date.'],
        [minutes(slot.end) - minutes(slot.start) !== 30, 'Each consultation slot must be 30 minutes.'],
        [!trimText(slot.location), 'Enter a location or meeting details.'],
        [!hasValidCampusForMode(slot), 'Choose a valid campus for an in-person consultation.'],
        [hasSlotOverlap(slot, slots, ignoredId), 'This time overlaps an existing slot.'],
    ];
}

export function validateSlot(slot, slots, ignoredId) {
    if (!hasValidSlotDateTime(slot)) {
        return 'Enter a valid date and time.';
    }
    const failed = slotValidationChecks(slot, slots, ignoredId).find(([invalid]) => invalid);
    if (!failed) {
        return '';
    }
    return failed[1];
}

export function normalizeExceptionRange(exception) {
    if (typeof exception === 'string') {
        return { start: exception, end: exception };
    }
    if (exception != null && typeof exception === 'object') {
        return { start: exception.start || '', end: exception.end || '' };
    }
    return { start: '', end: '' };
}

function rangeContainsDate(range, date) {
    return Boolean(range.start && range.end && range.start <= date && date <= range.end);
}

export function exceptionIncludes(exceptions, date) {
    return (exceptions || []).some((entry) => rangeContainsDate(normalizeExceptionRange(entry), date));
}

export function isValidException(exception) {
    const range = normalizeExceptionRange(exception);
    if (!isValidCalendarDate(range.start)) {
        return false;
    }
    if (!isValidCalendarDate(range.end)) {
        return false;
    }
    return range.start <= range.end;
}

export function hasCompleteScheduleWeek(rows) {
    if (!Array.isArray(rows)) {
        return false;
    }
    if (rows.length !== SCHEDULE_WEEKDAYS.length) {
        return false;
    }
    return SCHEDULE_WEEKDAYS.every((day) => rows.some((row) => row?.day === day));
}

function isValidIntervalRange(interval) {
    if (!interval || !isValidTime(interval.start)) {
        return false;
    }
    if (!isValidTime(interval.end)) {
        return false;
    }
    const duration = minutes(interval.end) - minutes(interval.start);
    return duration > 0 && duration % 30 === 0;
}

function validateIntervalEntries(row, intervals, resolveLocation) {
    for (const interval of intervals) {
        if (!isValidIntervalRange(interval)) {
            return { code: 'invalidInterval' };
        }
        if (row.enabled && !trimText(resolveLocation(interval, row))) {
            return { code: 'missingLocation' };
        }
    }
    return null;
}

function intervalsOverlapTime(a, b) {
    return a.start < b.end && b.start < a.end;
}

function hasAnyOverlap(intervals) {
    for (let index = 0; index < intervals.length; index += 1) {
        for (let other = index + 1; other < intervals.length; other += 1) {
            if (intervalsOverlapTime(intervals[index], intervals[other])) {
                return true;
            }
        }
    }
    return false;
}

function hasOutOfOrderInterval(intervals) {
    for (let index = 1; index < intervals.length; index += 1) {
        if (intervals[index].start < intervals[index - 1].start) {
            return true;
        }
    }
    return false;
}

function getDayIntervals(row) {
    if (row && Array.isArray(row.intervals)) {
        return row.intervals;
    }
    return [];
}

function resolveDayLocationFn(options) {
    if (typeof options.resolveLocation === 'function') {
        return options.resolveLocation;
    }
    return (interval) => interval && interval.location;
}

function isEnabledDayMissingIntervals(row, intervals) {
    if (!row || !row.enabled) {
        return false;
    }
    return intervals.length === 0;
}

function checkDayIntervalCount(row, intervals) {
    if (intervals.length > MAX_INTERVALS_PER_DAY) {
        return { code: 'tooManyIntervals' };
    }
    if (isEnabledDayMissingIntervals(row, intervals)) {
        return { code: 'missingIntervals' };
    }
    return null;
}

function checkIntervalOrderAndOverlap(intervals) {
    if (hasAnyOverlap(intervals)) {
        return { code: 'overlap' };
    }
    if (hasOutOfOrderInterval(intervals)) {
        return { code: 'outOfOrder' };
    }
    return null;
}

export function validateScheduleDay(row, options = {}) {
    const intervals = getDayIntervals(row);
    const countError = checkDayIntervalCount(row, intervals);
    if (countError) {
        return countError;
    }
    if (!row || intervals.length === 0) {
        return null;
    }
    const resolveLocation = resolveDayLocationFn(options);
    return validateIntervalEntries(row, intervals, resolveLocation)
        || checkIntervalOrderAndOverlap(intervals);
}

export function validateDayRow(row, fallbackLocation) {
    if (!row) {
        return '';
    }
    const normalizedRow = Object.assign({}, row, { intervals: intervalsOf(row) });
    const result = validateScheduleDay(normalizedRow, {
        resolveLocation: (interval) => resolveIntervalLocation(interval, row, fallbackLocation),
    });
    if (!result) {
        return '';
    }
    return `${row.day}: ${DAY_VALIDATION_MESSAGES[result.code] || 'check the intervals.'}`;
}

export function validateWeeklyHours(weekly, fallbackLocation) {
    if (!hasCompleteScheduleWeek(weekly)) {
        return 'Provide one weekly availability row for each weekday from Monday to Friday.';
    }
    for (const row of weekly) {
        const error = validateDayRow(row, fallbackLocation);
        if (error) {
            return error;
        }
    }
    return '';
}
