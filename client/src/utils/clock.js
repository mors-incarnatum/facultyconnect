import { businessDate, businessClockTime, businessSlotTime } from '../../../shared/businessTime.mjs';
import { addDays } from './format.js';
import { AUTO_DECLINE_HOURS } from '../../../shared/appointmentPolicy.mjs';

function isValidClock(now) {
    return now instanceof Date && !Number.isNaN(now.getTime());
}

function hasSlotFieldStrings(slot, field) {
    if (!slot) {
        return false;
    }
    if (typeof slot.date !== 'string') {
        return false;
    }
    return typeof slot[field] === 'string';
}

export function slotTime(slot, field = 'start') {
    if (!hasSlotFieldStrings(slot, field)) {
        return NaN;
    }
    return businessSlotTime(slot.date, slot[field]);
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
    return businessDate(now);
}

export function defaultSlotDateTime(today, now) {
    if (!isValidClock(now)) {
        return { date: today, start: '09:00' };
    }

    const deadline = new Date(now.getTime() + AUTO_DECLINE_HOURS * 60 * 60 * 1000);
    let date = businessDate(deadline);
    const time = businessClockTime(deadline);
    const [hours, minutes] = time.split(':').map(Number);
    let nextMinutes = (Math.floor((hours * 60 + minutes) / 30) + 1) * 30;
    if (nextMinutes < 9 * 60) {
        nextMinutes = 9 * 60;
    }
    if (nextMinutes >= 23 * 60 + 30) {
        date = addDays(date, 1);
        nextMinutes = 9 * 60;
    }
    return {
        date,
        start: `${String(Math.floor(nextMinutes / 60)).padStart(2, '0')}:${String(nextMinutes % 60).padStart(2, '0')}`,
    };
}
