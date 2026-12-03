const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];
const DAYS = [
    'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

function parseTimeParts(hhmm) {
    if (typeof hhmm !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) {
        return null;
    }
    const [hours, minutes] = hhmm.split(':').map(Number);
    return [hours, minutes];
}

function isValidDate(date) {
    return date instanceof Date && !Number.isNaN(date.getTime());
}

export function parseDate(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
        return new Date(NaN);
    }
    return new Date(`${iso}T00:00:00.000Z`);
}

export function toIso(date) {
    if (!isValidDate(date)) {
        return '';
    }
    return date.toISOString().slice(0, 10);
}

export function addDays(iso, n) {
    const d = parseDate(iso);
    if (!isValidDate(d) || !Number.isFinite(n)) {
        return '';
    }
    d.setUTCDate(d.getUTCDate() + n);
    return toIso(d);
}

export function weekStartOf(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    const offset = (d.getUTCDay() + 6) % 7;
    return addDays(iso, -offset);
}

export function fmtLong(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function fmtShort(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${DAYS[d.getUTCDay()].slice(0, 3)}, ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`;
}

export function fmtMonthDay(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`;
}

export function fmtDayHeader(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${DAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()}`;
}

export function fmtTime(hhmm, withSuffix = true) {
    const parts = parseTimeParts(hhmm);
    if (!parts) {
        return '';
    }
    let [h, m] = parts;
    let suffix = 'AM';
    if (h >= 12) {
        suffix = 'PM';
    }
    h = h % 12 || 12;
    const base = `${h}:${String(m).padStart(2, '0')}`;
    if (withSuffix) {
        return `${base} ${suffix}`;
    }
    return base;
}

export function fmtRange(start, end) {
    const startParts = parseTimeParts(start);
    const endParts = parseTimeParts(end);
    if (!startParts || !endParts) {
        return '';
    }
    let sSuffix = 'AM';
    if (startParts[0] >= 12) {
        sSuffix = 'PM';
    }
    let eSuffix = 'AM';
    if (endParts[0] >= 12) {
        eSuffix = 'PM';
    }
    if (sSuffix === eSuffix) {
        return `${fmtTime(start, false)}–${fmtTime(end)}`;
    }
    return `${fmtTime(start)}–${fmtTime(end)}`;
}

export function addMinutes(hhmm, mins) {
    const parts = parseTimeParts(hhmm);
    if (!parts || !Number.isFinite(mins)) {
        return '';
    }
    const total = parts[0] * 60 + parts[1] + mins;
    if (total < 0 || total >= 24 * 60) {
        return '';
    }
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function minutesBetween(a, b) {
    const aParts = parseTimeParts(a);
    const bParts = parseTimeParts(b);
    if (!aParts || !bParts) {
        return NaN;
    }
    return bParts[0] * 60 + bParts[1] - (aParts[0] * 60 + aParts[1]);
}

export function initials(name) {
    if (typeof name !== 'string' || !name.trim()) {
        return '';
    }
    const cleaned = name.replace(/^(Dr\.|Prof\.)\s*/, '');
    const words = cleaned.split(/\s+/);
    const chars = [];
    for (let i = 0; i < words.length && chars.length < 2; i++) {
        if (words[i]) {
            chars.push(words[i][0]);
        }
    }
    return chars.join('');
}

export function cap(s) {
    if (typeof s !== 'string' || !s) {
        return '';
    }
    return s.charAt(0).toUpperCase() + s.slice(1);
}
