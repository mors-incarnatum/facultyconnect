import { minutesBetween } from './format.js';

export function utf8ByteLength(value) {
    return new TextEncoder().encode(String(value || '')).length;
}

export function validateEmail(value) {
    const email = String(value || '').trim();
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validateText(value, { required = false, max = 500 } = {}) {
    const text = String(value == null
        ? ''
        : value);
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
    return minutesBetween('00:00', start) + 30 >= 24 * 60
        ? 'A 30-minute consultation must end on the same day before midnight.'
        : '';
}

export function isSafeRecordId(value) {
    return /^[A-Za-z0-9_-]{1,100}$/.test(String(value || ''));
}

export function normalizeFieldErrors(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return {};
    }
    return Object.keys(value).reduce(function (result, key) {
        if (typeof value[key] !== 'string' || !value[key]) {
            return result;
        }
        const field = key === 'confirmPassword'
            ? 'confirm'
            : key.indexOf('weekly') >= 0
                ? 'weekly'
                : key.indexOf('exceptions') >= 0
                    ? 'exceptions'
                    : key.indexOf('weeks') >= 0
                        ? 'weeks'
                        : key;
        result[field] = value[key];
        return result;
    }, {});
}
