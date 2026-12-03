const { businessSlotTime } = require('../../shared/businessTime.mjs');

function toNowMs(now) {
    if (!(now instanceof Date)) {
        return NaN;
    }
    return now.getTime();
}

function slotTime(slot, field) {
    var key = field || 'start';
    if (!slot) {
        return NaN;
    }
    return businessSlotTime(slot.date, slot[key]);
}

function hasEnded(slot, now) {
    var nowMs = toNowMs(now);
    var endMs = slotTime(slot, 'end');
    if (!isFinite(nowMs) || !isFinite(endMs)) {
        return false;
    }
    return endMs <= nowMs;
}

function isFutureSlot(slot, now) {
    var nowMs = toNowMs(now);
    var startMs = slotTime(slot, 'start');
    if (!isFinite(nowMs) || !isFinite(startMs)) {
        return false;
    }
    return startMs > nowMs;
}

const clock = {
    slotTime: slotTime,
    hasEnded: hasEnded,
    isFutureSlot: isFutureSlot
};

module.exports = clock;
