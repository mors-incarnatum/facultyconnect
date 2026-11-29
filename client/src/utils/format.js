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
    const parts = iso.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function toIso(date) {
    if (!isValidDate(date)) {
        return '';
    }
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function addDays(iso, n) {
    const d = parseDate(iso);
    if (!isValidDate(d) || !Number.isFinite(n)) {
        return '';
    }
    d.setDate(d.getDate() + n);
    return toIso(d);
}

export function weekStartOf(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    const offset = (d.getDay() + 6) % 7;
    return addDays(iso, -offset);
}

export function fmtLong(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function fmtShort(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${DAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

export function fmtMonthDay(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

export function fmtDayHeader(iso) {
    const d = parseDate(iso);
    if (!isValidDate(d)) {
        return '';
    }
    return `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()}`;
}

export function fmtTime(hhmm, withSuffix = true) {
    const parts = parseTimeParts(hhmm);
    if (!parts) {
        return '';
    }
    let [h, m] = parts;
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    const base = `${h}:${String(m).padStart(2, '0')}`;
    return withSuffix ? `${base} ${suffix}` : base;
}

export function fmtRange(start, end) {
    const startParts = parseTimeParts(start);
    const endParts = parseTimeParts(end);
    if (!startParts || !endParts) {
        return '';
    }
    const sSuffix = startParts[0] >= 12 ? 'PM' : 'AM';
    const eSuffix = endParts[0] >= 12 ? 'PM' : 'AM';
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
