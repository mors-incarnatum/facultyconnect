export const BUSINESS_TIME_ZONE = 'Asia/Manila';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const dateFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});
const timeFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: BUSINESS_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});

export function businessDate(now = new Date()) {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
        return '';
    }
    const parts = Object.fromEntries(dateFormat.formatToParts(now).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

export function businessClockTime(now = new Date()) {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
        return '';
    }
    return timeFormat.format(now);
}

function isValidSlotDateAndTime(date, time) {
    if (typeof date !== 'string' || !DATE_PATTERN.test(date)) {
        return false;
    }
    if (typeof time !== 'string' || !TIME_PATTERN.test(time)) {
        return false;
    }
    return true;
}

export function businessSlotTime(date, time) {
    if (!isValidSlotDateAndTime(date, time)) {
        return NaN;
    }
    const calendarDate = new Date(`${date}T00:00:00.000Z`);
    if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== date) {
        return NaN;
    }
    // Current Manila schedules use Philippine Standard Time (UTC+08:00).
    return Date.parse(`${date}T${time}:00.000+08:00`);
}
