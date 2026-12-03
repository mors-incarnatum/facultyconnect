import { fmtShort, fmtTime } from './format.js';
import { hasEnded, isFutureSlot, slotTime } from './clock.js';
import {
    ACTIVE,
    AUTO_DECLINE_HOURS,
    facultyTransitions as getFacultyTransitions,
    isRequestOpen as isRequestOpenByPolicy,
    requestDeadline as getRequestDeadline,
    shouldAutoDecline as shouldAutoDeclineByPolicy,
    STATUSES,
} from '../../../shared/appointmentPolicy.mjs';
import {
    defaultWeeklyHours,
    exceptionIncludes,
    intervalsOf,
    isValidException,
    MAX_INTERVALS_PER_DAY,
    validateSlot,
    validateWeeklyHours,
} from '../../../shared/schedulePolicy.mjs';
import { businessDate, businessClockTime } from '../../../shared/businessTime.mjs';

export const UNIVERSITY = 'De La Salle University';
export const SEMESTER = 'Term 1, AY 2026–2027';
export const departments = [
    'Software Technology',
    'Information Technology',
    'Computer Technology',
];

export {
    ACTIVE,
    AUTO_DECLINE_HOURS,
    defaultWeeklyHours,
    exceptionIncludes,
    intervalsOf,
    isValidException,
    MAX_INTERVALS_PER_DAY,
    STATUSES,
    validateSlot,
    validateWeeklyHours,
};

export const AUTO_DECLINED_MESSAGE = `This request was automatically declined because it was not accepted ${AUTO_DECLINE_HOURS} hours before the consultation.`;
export const AUTO_DECLINED_FACULTY_MESSAGE = AUTO_DECLINED_MESSAGE;
export const REQUEST_CLOSED_MESSAGE = `Requests for this time closed ${AUTO_DECLINE_HOURS} hours before the consultation, so it can no longer be booked. Choose a later time.`;

function formatDateTimeClock(date) {
    return fmtTime(businessClockTime(date));
}

export function requestDeadline(slot) {
    return getRequestDeadline(slotTime(slot));
}

export function isRequestOpen(slot, now) {
    return Boolean(slot && now instanceof Date && isRequestOpenByPolicy(slotTime(slot), now.getTime()));
}

export function shouldAutoDecline(appointment, slot, now) {
    let slotMs = Number.NaN;
    if (slot) {
        slotMs = slotTime(slot);
    }
    let nowMs = Number.NaN;
    if (now instanceof Date) {
        nowMs = now.getTime();
    }
    return shouldAutoDeclineByPolicy(appointment, slotMs, nowMs, Boolean(slot));
}

export function formatDeadline(slot) {
    const deadlineMs = requestDeadline(slot);
    if (Number.isNaN(deadlineMs)) {
        return '';
    }
    const d = new Date(deadlineMs);
    return `${fmtShort(businessDate(d))}, ${formatDateTimeClock(d)}`;
}

function buildSlotLookup(slots) {
    const map = new Map();
    for (const slot of slots || []) {
        map.set(slot.id, slot);
    }
    return map;
}

function declineExpiredAppointment(appointment, slotMap, now) {
    if (appointment.status !== 'pending') {
        return appointment;
    }
    const slot = slotMap.get(appointment.slotId) || null;
    if (!shouldAutoDecline(appointment, slot, now)) {
        return appointment;
    }
    return Object.assign({}, appointment, { status: 'declined', autoDeclined: true });
}

export function applyAutoDecline(appointments, slots, now) {
    if (!Array.isArray(appointments) || appointments.length === 0) {
        return appointments;
    }
    const slotMap = buildSlotLookup(slots);
    let changed = false;
    const next = appointments.map(function (appointment) {
        const updated = declineExpiredAppointment(appointment, slotMap, now);
        if (updated !== appointment) {
            changed = true;
        }
        return updated;
    });
    if (changed) {
        return next;
    }
    return appointments;
}

export function isCurrentAppointment(appointment, slot, now) {
    if (!appointment || !slot) {
        return false;
    }
    if (!ACTIVE.includes(appointment.status)) {
        return false;
    }
    return !hasEnded(slot, now);
}

export function canManageAppointment(appointment, slot, now) {
    if (!appointment || !slot) {
        return false;
    }
    if (!ACTIVE.includes(appointment.status)) {
        return false;
    }
    if (shouldAutoDecline(appointment, slot, now)) {
        return false;
    }
    return isFutureSlot(slot, now);
}

export const CAMPUS_OPTIONS = ['Manila', 'Laguna'];

const AVATAR_PALETTE = ['#2d5a48', '#8a5a1f', '#4a5f8a', '#7a4a6a', '#3f7a5a', '#9a5a3a'];

function paletteIndexForKey(key) {
    const numeric = /^f(\d+)$/i.exec(key);
    if (numeric) {
        const idx = (Number(numeric[1]) - 1) % AVATAR_PALETTE.length;
        if (idx >= 0) {
            return idx;
        }
        return 0;
    }
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) {
        hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    return hash % AVATAR_PALETTE.length;
}

export function personColor(person) {
    if (person && person.color) {
        return person.color;
    }
    let idOrName = '';
    if (person) {
        idOrName = person.id || person.name || '';
    }
    const key = String(idOrName);
    if (!key) {
        return 'var(--green)';
    }
    return AVATAR_PALETTE[paletteIndexForKey(key)];
}

function resolveBaseSlotLocation(slot) {
    if (slot.location) {
        return slot.location;
    }
    if (slot.mode === 'online') {
        return 'Online consultation';
    }
    return '';
}

export function formatSlotLocation(slot) {
    if (!slot) {
        return '';
    }
    const loc = resolveBaseSlotLocation(slot);
    if (slot.mode === 'online' || !slot.campus) {
        return loc;
    }
    if (!loc) {
        return slot.campus;
    }
    return `${loc} · ${slot.campus}`;
}

export function facultyTransitions(appointment, slot, now) {
    if (!appointment || !slot) {
        return [];
    }
    return getFacultyTransitions(appointment.status, {
        requestOpen: isRequestOpen(slot, now),
        slotEnded: hasEnded(slot, now),
        slotFuture: isFutureSlot(slot, now),
    });
}

export function modeLabel(slot) {
    if (slot && slot.mode === 'online') {
        return 'Online';
    }
    return 'In person';
}

export function todayLabel(now) {
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
        return '';
    }
    const date = businessDate(now);
    return `${fmtShort(date)}, ${date.slice(0, 4)} · ${formatDateTimeClock(now)} · Manila time`;
}

export function topicLine(a) {
    if (a && a.topic) {
        return `${a.subject} · ${a.topic}`;
    }
    return 'No topic added';
}
