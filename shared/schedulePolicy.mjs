// Shared weekly schedule limits and pure checks used by the browser and server.
export const MAX_INTERVALS_PER_DAY = 12;
export const MAX_EXCEPTIONS = 100;
export const SCHEDULE_WEEKDAYS = Object.freeze(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function minutes(value) {
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

export function hasCompleteScheduleWeek(rows) {
    return Array.isArray(rows) && rows.length === SCHEDULE_WEEKDAYS.length
        && SCHEDULE_WEEKDAYS.every((day) => rows.some((row) => row?.day === day));
}

export function validateScheduleDay(row, options = {}) {
    const intervals = row && Array.isArray(row.intervals) ? row.intervals : [];
    if (intervals.length > MAX_INTERVALS_PER_DAY) {
        return { code: 'tooManyIntervals' };
    }
    if (!row || !row.enabled && intervals.length === 0) {
        return null;
    }
    if (row.enabled && intervals.length === 0) {
        return { code: 'missingIntervals' };
    }

    const resolveLocation = typeof options.resolveLocation === 'function'
        ? options.resolveLocation
        : function (interval) { return interval && interval.location; };

    for (const interval of intervals) {
        if (!interval || typeof interval.start !== 'string' || !TIME_PATTERN.test(interval.start)
            || typeof interval.end !== 'string' || !TIME_PATTERN.test(interval.end)) {
            return { code: 'invalidInterval' };
        }
        const duration = minutes(interval.end) - minutes(interval.start);
        if (duration <= 0 || duration % 30 !== 0) {
            return { code: 'invalidInterval' };
        }
        if (row.enabled) {
            const location = resolveLocation(interval, row);
            if (typeof location !== 'string' || !location.trim()) {
                return { code: 'missingLocation' };
            }
        }
    }

    for (let index = 0; index < intervals.length; index += 1) {
        for (let other = index + 1; other < intervals.length; other += 1) {
            if (intervals[index].start < intervals[other].end
                && intervals[other].start < intervals[index].end) {
                return { code: 'overlap' };
            }
        }
    }

    for (let index = 1; index < intervals.length; index += 1) {
        if (intervals[index].start < intervals[index - 1].start) {
            return { code: 'outOfOrder' };
        }
    }
    return null;
}
