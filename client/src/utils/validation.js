import { minutesBetween } from './format.js';

export function utf8ByteLength(value) {
    return new TextEncoder().encode(String(value || '')).length;
}

export function validateEmail(value) {
    const email = String(value || '').trim();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validateText(value, { required = false, max = 500 } = {}) {
    let rawText = '';
    if (value != null) {
        rawText = value;
    }
    const text = String(rawText);
    if (required && !text.trim()) {
        return 'This field is required.';
    }
    if (text.length > max) {
        return `Use ${max} characters or fewer.`;
    }
    return '';
}

export function isCalendarDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) {
        return false;
    }
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function slotSameDayError(start) {
    if (minutesBetween('00:00', start) + 30 >= 24 * 60) {
        return 'A 30-minute consultation must end on the same day before midnight.';
    }
    return '';
}

export function isSafeRecordId(value) {
    return /^[A-Za-z0-9_-]{1,100}$/.test(String(value || ''));
}

function isPlainObject(value) {
    if (!value) {
        return false;
    }
    if (typeof value !== 'object') {
        return false;
    }
    return !Array.isArray(value);
}

export function normalizeFieldErrors(value) {
    if (!isPlainObject(value)) {
        return {};
    }
    return Object.keys(value).reduce(function (result, key) {
        if (typeof value[key] !== 'string' || !value[key]) {
            return result;
        }
        let field = key;
        if (key === 'confirmPassword') {
            field = 'confirm';
        } else if (key.indexOf('weekly') >= 0) {
            field = 'weekly';
        } else if (key.indexOf('exceptions') >= 0) {
            field = 'exceptions';
        } else if (key.indexOf('weeks') >= 0) {
            field = 'weeks';
        }
        result[field] = value[key];
        return result;
    }, {});
}
