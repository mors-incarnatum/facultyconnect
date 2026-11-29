const format = require('./format.js');

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function toNowMs(now) {
    if (!(now instanceof Date)) {
        return NaN;
    }
    return now.getTime();
}

function slotTime(slot, field) {
    var key = field || 'start';
    if (!slot || typeof slot.date !== 'string' || typeof slot[key] !== 'string') {
        return NaN;
    }
    if (!TIME_PATTERN.test(slot[key])) {
        return NaN;
    }

    var date = format.parseDate(slot.date);
    if (isNaN(date.getTime())) {
        return NaN;
    }

    var parts = slot[key].split(':');
    date.setHours(Number(parts[0]), Number(parts[1]), 0, 0);
    return date.getTime();
}

function hasEnded(slot, now) {
    var nowMs = toNowMs(now);
    var endMs = slotTime(slot, 'end');
    return isFinite(nowMs) && isFinite(endMs) && endMs <= nowMs;
}

function isFutureSlot(slot, now) {
    var nowMs = toNowMs(now);
    var startMs = slotTime(slot, 'start');
    return isFinite(nowMs) && isFinite(startMs) && startMs > nowMs;
}

const clock = {
    slotTime: slotTime,
    hasEnded: hasEnded,
    isFutureSlot: isFutureSlot
};

module.exports = clock;
