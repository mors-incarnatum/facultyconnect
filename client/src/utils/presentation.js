import { fmtShort, fmtTime, minutesBetween, parseDate, toIso } from './format.js';
import { hasEnded, isFutureSlot, slotTime } from './clock.js';

export const UNIVERSITY = 'De La Salle University';
export const SEMESTER = 'Term 1, AY 2026–2027';
export const departments = [
    'Software Technology',
    'Information Technology',
    'Computer Technology',
];

export const ACTIVE = ['pending', 'confirmed'];
export const STATUSES = ['pending', 'confirmed', 'completed', 'declined', 'cancelled'];

export const AUTO_DECLINE_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

export const AUTO_DECLINED_MESSAGE = 'This request was automatically declined because it was not accepted 24 hours before the consultation.';
export const AUTO_DECLINED_FACULTY_MESSAGE = AUTO_DECLINED_MESSAGE;
export const REQUEST_CLOSED_MESSAGE = 'Requests for this time closed 24 hours before the consultation, so it can no longer be booked. Choose a later time.';

function formatDateTimeClock(date) {
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return fmtTime(`${hours}:${minutes}`);
}

export function requestDeadline(slot) {
    return slotTime(slot) - AUTO_DECLINE_HOURS * HOUR_MS;
}

export function isRequestOpen(slot, now) {
    return Boolean(slot && now instanceof Date && now.getTime() < requestDeadline(slot));
}

export function shouldAutoDecline(appointment, slot, now) {
    return Boolean(
        appointment
        && appointment.status === 'pending'
        && slot
        && !isRequestOpen(slot, now)
    );
}

export function formatDeadline(slot) {
    const deadlineMs = requestDeadline(slot);
    if (Number.isNaN(deadlineMs)) {
        return '';
    }
    const d = new Date(deadlineMs);
    return `${fmtShort(toIso(d))}, ${formatDateTimeClock(d)}`;
}

export function applyAutoDecline(appointments, slots, now) {
    if (!Array.isArray(appointments) || appointments.length === 0) {
        return appointments;
    }
    const slotMap = new Map();
    for (const s of slots || []) {
        slotMap.set(s.id, s);
    }

    let changed = false;
    const next = appointments.map(function (appointment) {
        if (appointment.status !== 'pending') {
            return appointment;
        }
        const slot = slotMap.get(appointment.slotId) || null;
        if (!shouldAutoDecline(appointment, slot, now)) {
            return appointment;
        }
        changed = true;
        return Object.assign({}, appointment, { status: 'declined', autoDeclined: true });
    });

    return changed ? next : appointments;
}

export function isCurrentAppointment(appointment, slot, now) {
    return Boolean(appointment && slot) && ACTIVE.includes(appointment.status) && !hasEnded(slot, now);
}

export function canManageAppointment(appointment, slot, now) {
    return (
        Boolean(appointment && slot)
        && ACTIVE.includes(appointment.status)
        && !shouldAutoDecline(appointment, slot, now)
        && isFutureSlot(slot, now)
    );
}

export const CAMPUS_OPTIONS = ['Manila', 'Laguna'];

const AVATAR_PALETTE = ['#2d5a48', '#8a5a1f', '#4a5f8a', '#7a4a6a', '#3f7a5a', '#9a5a3a'];

export function personColor(person) {
    if (person && person.color) {
        return person.color;
    }
    const key = String((person && (person.id || person.name)) || '');
    if (!key) {
        return 'var(--green)';
    }
    const numeric = /^f(\d+)$/i.exec(key);
    if (numeric) {
        const idx = (Number(numeric[1]) - 1) % AVATAR_PALETTE.length;
        return AVATAR_PALETTE[idx >= 0 ? idx : 0];
    }
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
        hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function formatSlotLocation(slot) {
    if (!slot) {
        return '';
    }
    const loc = slot.location || (slot.mode === 'online' ? 'Online consultation' : '');
    if (slot.mode === 'online' || !slot.campus) {
        return loc;
    }
    return loc ? `${loc} · ${slot.campus}` : slot.campus;
}

export function defaultWeeklyHours(defaultLocation, secondArg, thirdCampus) {
    const manilaLocation = typeof defaultLocation === 'string' && defaultLocation.trim() ? defaultLocation.trim() : '';
    let primaryCampus;
    let lagunaLocation;

    if (secondArg === 'Manila' || secondArg === 'Laguna' || !secondArg) {
        primaryCampus = secondArg === 'Laguna' ? 'Laguna' : 'Manila';
        lagunaLocation = manilaLocation;
    } else {
        lagunaLocation = typeof secondArg === 'string' && secondArg.trim() ? secondArg.trim() : manilaLocation;
        primaryCampus = thirdCampus === 'Laguna' ? 'Laguna' : 'Manila';
    }

    function row(day, enabled, start, end, location, campus) {
        return {
            day: day,
            enabled: enabled,
            intervals: [{ start: start, end: end, location: location, campus: campus }],
        };
    }

    return [
        row('Monday', true, '13:00', '15:00', manilaLocation, primaryCampus),
        row('Tuesday', true, '13:00', '15:00', lagunaLocation, 'Laguna'),
        row('Wednesday', false, '13:00', '15:00', manilaLocation, primaryCampus),
        row('Thursday', true, '10:00', '12:00', manilaLocation, primaryCampus),
        row('Friday', true, '09:00', '11:00', lagunaLocation, 'Laguna'),
    ];
}

export function intervalsOf(row) {
    if (!row) {
        return [];
    }
    const rowLoc = typeof row.location === 'string' ? row.location : '';
    const rowCampus = typeof row.campus === 'string' ? row.campus : '';
    if (Array.isArray(row.intervals)) {
        return row.intervals.map(function (item) {
            return {
                start: item.start,
                end: item.end,
                location: typeof item.location === 'string' ? item.location : rowLoc,
                campus: typeof item.campus === 'string' && item.campus.trim() ? item.campus : rowCampus,
            };
        });
    }
    return [{ start: row.start, end: row.end, location: rowLoc, campus: rowCampus }];
}

export function facultyTransitions(appointment, slot, now) {
    if (!appointment || !slot) {
        return [];
    }
    if (appointment.status === 'pending') {
        return isRequestOpen(slot, now) ? ['confirmed', 'declined'] : [];
    }
    if (appointment.status === 'confirmed') {
        if (hasEnded(slot, now)) {
            return ['completed'];
        }
        if (isFutureSlot(slot, now)) {
            return ['cancelled'];
        }
        return [];
    }
    return [];
}

function isValidTime(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '');
}

function isValidCalendarDate(value) {
    return typeof value === 'string'
        && /^\d{4}-\d{2}-\d{2}$/.test(value)
        && toIso(parseDate(value)) === value;
}

function hasSlotOverlap(slot, slots, ignoredId) {
    return (slots || []).some(function (s) {
        return (
            s.id !== ignoredId
            && s.facultyId === slot.facultyId
            && s.date === slot.date
            && s.start < slot.end
            && slot.start < s.end
        );
    });
}

export function validateSlot(slot, slots, ignoredId) {
    if (!slot || !/^\d{4}-\d{2}-\d{2}$/.test(slot.date || '') || !isValidTime(slot.start) || !isValidTime(slot.end)) {
        return 'Enter a valid date and time.';
    }
    if (!isValidCalendarDate(slot.date)) {
        return 'Enter a valid calendar date.';
    }
    if (minutesBetween(slot.start, slot.end) !== 30) {
        return 'Each consultation slot must be 30 minutes.';
    }
    if (!slot.location || !slot.location.trim()) {
        return 'Enter a location or meeting details.';
    }
    if (hasSlotOverlap(slot, slots, ignoredId)) {
        return 'This time overlaps an existing slot.';
    }
    return '';
}

export function exceptionIncludes(exceptions, date) {
    return (exceptions || []).some(function (e) {
        if (typeof e === 'string') {
            return e === date;
        }
        return Boolean(e && e.start <= date && date <= e.end);
    });
}

function isValidInterval(interval) {
    if (!interval || !isValidTime(interval.start) || !isValidTime(interval.end)) {
        return false;
    }
    const duration = minutesBetween(interval.start, interval.end);
    return duration > 0 && duration % 30 === 0;
}

function hasIntervalOverlap(intervals, index) {
    const target = intervals[index];
    return intervals.some(function (other, j) {
        return j !== index && target.start < other.end && other.start < target.end;
    });
}

function resolveIntervalLocation(interval, row, fallbackLocation) {
    if (interval && typeof interval.location === 'string') {
        return interval.location.trim();
    }
    if (row && typeof row.location === 'string' && row.location.trim()) {
        return row.location.trim();
    }
    return typeof fallbackLocation === 'string' ? fallbackLocation.trim() : '';
}

function validateDayRow(row, fallbackLocation) {
    if (!row || !row.enabled) {
        return '';
    }
    const intervals = intervalsOf(row);
    if (!intervals.length) {
        return `${row.day}: add at least one interval.`;
    }
    for (let i = 0; i < intervals.length; i++) {
        if (!isValidInterval(intervals[i])) {
            return `${row.day}: choose a time range in 30-minute intervals.`;
        }
        if (!resolveIntervalLocation(intervals[i], row, fallbackLocation)) {
            return `${row.day}: enter a room or location for each timeslot.`;
        }
    }
    for (let i = 0; i < intervals.length; i++) {
        if (hasIntervalOverlap(intervals, i)) {
            return `${row.day}: intervals must not overlap.`;
        }
    }
    return '';
}

export function validateWeeklyHours(weekly, fallbackLocation) {
    if (!Array.isArray(weekly)) {
        return 'Invalid weekly schedule.';
    }
    for (const row of weekly) {
        const error = validateDayRow(row, fallbackLocation);
        if (error) {
            return error;
        }
    }
    return '';
}

export function isValidException(exception) {
    if (!exception) {
        return false;
    }
    const start = typeof exception === 'string' ? exception : exception.start;
    const end = typeof exception === 'string' ? exception : exception.end;
    return isValidCalendarDate(start) && isValidCalendarDate(end) && start <= end;
}

export function modeLabel(slot) {
    return slot && slot.mode === 'online' ? 'Online' : 'In person';
}

export function todayLabel(now) {
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
        return '';
    }
    return `${fmtShort(toIso(now))}, ${now.getFullYear()} · ${formatDateTimeClock(now)} · Local time`;
}

export function topicLine(a) {
    return a && a.topic ? `${a.subject} · ${a.topic}` : 'No topic added';
}
