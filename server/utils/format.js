const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function parseDate(iso) {
    if (typeof iso !== 'string' || !DATE_PATTERN.test(iso)) {
        return new Date(NaN);
    }
    var parts = iso.split('-');
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var d = Number(parts[2]);
    return new Date(y, m - 1, d);
}

function toIso(date) {
    if (!(date instanceof Date) || isNaN(date.getTime())) {
        return '';
    }
    var year = date.getFullYear();
    var month = String(date.getMonth() + 1).padStart(2, '0');
    var day = String(date.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
}

function addDays(iso, n) {
    var d = parseDate(iso);
    if (isNaN(d.getTime()) || typeof n !== 'number' || !isFinite(n)) {
        return '';
    }
    d.setDate(d.getDate() + n);
    return toIso(d);
}

function toMinutes(hhmm) {
    if (typeof hhmm !== 'string' || !TIME_PATTERN.test(hhmm)) {
        return NaN;
    }
    var parts = hhmm.split(':');
    return Number(parts[0]) * 60 + Number(parts[1]);
}

function addMinutes(hhmm, mins) {
    var base = toMinutes(hhmm);
    if (isNaN(base) || typeof mins !== 'number' || !isFinite(mins)) {
        return '';
    }
    var total = base + mins;
    if (total < 0 || total >= 24 * 60) {
        return '';
    }
    var nextHours = String(Math.floor(total / 60)).padStart(2, '0');
    var nextMinutes = String(total % 60).padStart(2, '0');
    return nextHours + ':' + nextMinutes;
}

function minutesBetween(a, b) {
    var startMins = toMinutes(a);
    var endMins = toMinutes(b);
    if (isNaN(startMins) || isNaN(endMins)) {
        return NaN;
    }
    return endMins - startMins;
}

const format = {
    parseDate: parseDate,
    toIso: toIso,
    addDays: addDays,
    addMinutes: addMinutes,
    minutesBetween: minutesBetween
};

module.exports = format;
