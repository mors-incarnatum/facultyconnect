import { parseDate, toIso } from './format.js';

function isValidClock(now) {
    return now instanceof Date && !Number.isNaN(now.getTime());
}

export function slotTime(slot, field = 'start') {
    if (!slot || typeof slot.date !== 'string' || typeof slot[field] !== 'string') {
        return NaN;
    }
    const date = parseDate(slot.date);
    if (Number.isNaN(date.getTime())) {
        return NaN;
    }
    const parts = slot[field].split(':').map(Number);
    if (parts.length !== 2 || parts.some(Number.isNaN)) {
        return NaN;
    }
    const [hours, minutes] = parts;
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
        return NaN;
    }
    date.setHours(hours, minutes, 0, 0);
    return date.getTime();
}

export function hasEnded(slot, now) {
    if (!isValidClock(now)) {
        return false;
    }
    return slotTime(slot, 'end') <= now.getTime();
}

export function isFutureSlot(slot, now) {
    if (!isValidClock(now)) {
        return false;
    }
    return slotTime(slot) > now.getTime();
}

export function localDate(now) {
    if (!isValidClock(now)) {
        return '';
    }
    return toIso(now);
}
