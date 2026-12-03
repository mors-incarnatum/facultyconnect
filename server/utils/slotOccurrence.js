const { createHash } = require('node:crypto');

const WEEKLY_ID_PATTERN = /^wk-[a-f0-9]{64}$/;

function weeklySlotId(slot) {
    const origin = JSON.stringify([slot.facultyId, slot.date, slot.start, slot.end]);
    return 'wk-' + createHash('sha256').update(origin).digest('hex');
}

function isWeeklySlotId(id) {
    return typeof id === 'string' && WEEKLY_ID_PATTERN.test(id);
}

module.exports = { weeklySlotId, isWeeklySlotId };
