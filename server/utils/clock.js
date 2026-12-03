const { businessSlotTime } = require('../../shared/businessTime.mjs');

function toNowMs(now) {
    if (!(now instanceof Date)) {
        return NaN;
    }
    return now.getTime();
}

function slotTime(slot, field) {
    var key = field || 'start';
    return slot
        ? businessSlotTime(slot.date, slot[key])
        : NaN;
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
