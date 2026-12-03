import { defaultWeeklyHours, intervalsOf } from './presentation.js';

function serializeInterval(interval, row, schedule) {
    return {
        start: interval.start,
        end: interval.end,
        location: interval.location || row.location || schedule.location || '',
        campus: interval.campus || row.campus || schedule.campus || '',
    };
}

function serializeWeeklyRow(row, schedule) {
    return {
        day: row.day,
        enabled: row.enabled,
        intervals: intervalsOf(row).map(function (interval) {
            return serializeInterval(interval, row, schedule);
        }),
    };
}

/**
 * Serializes a faculty weekly schedule state object for POST /api/faculty/schedule.
 */
export function serializeSchedule(schedule) {
    return {
        weekly: schedule.weekly.map(function (row) {
            return serializeWeeklyRow(row, schedule);
        }),
        exceptions: schedule.exceptions,
        weeks: schedule.weeks,
        location: schedule.location,
        campus: schedule.campus,
    };
}

/**
 * Replaces a faculty member's slots in prev unless isFullSnapshot or missing facultyId replaces all.
 */
export function mergeFacultySlots(prev, nextSlots, facultyId, isFullSnapshot) {
    if (isFullSnapshot || !facultyId) {
        return nextSlots;
    }
    const otherSlots = prev.filter(function (slot) {
        return slot.facultyId !== facultyId;
    });
    const ownSlots = nextSlots.filter(function (slot) {
        return slot.facultyId === facultyId;
    });
    return otherSlots.concat(ownSlots);
}

/**
 * Normalizes a schedule document returned by the faculty availability API.
 */
export function normalizeScheduleDoc(doc) {
    return {
        weekly: doc.weekly,
        exceptions: doc.exceptions || [],
        location: doc.location,
        campus: doc.campus || 'Manila',
        weeks: doc.weeks || 4,
    };
}

/**
 * Builds the default schedule shape for a faculty user without a persisted schedule yet.
 */
export function buildDefaultFacultySchedule(user) {
    let defaultOffice = '';
    let defaultCampus = 'Manila';
    if (user && user.office) {
        defaultOffice = user.office;
    }
    if (user && user.campus) {
        defaultCampus = user.campus;
    }
    return {
        weekly: defaultWeeklyHours(defaultOffice, defaultCampus),
        exceptions: [],
        location: defaultOffice,
        campus: defaultCampus,
        weeks: 4,
    };
}

/**
 * Returns whether an availability API response indicates success.
 */
export function isAvailabilitySuccess(res) {
    return Boolean(res && res.ok && res.data && res.data.ok);
}

function hasResponseError(res) {
    if (!res) {
        return false;
    }
    if (!res.data) {
        return false;
    }
    return Boolean(res.data.error);
}

function readErrorText(res, fallbackMessage) {
    if (hasResponseError(res)) {
        return res.data.error;
    }
    return (res && res.error) || fallbackMessage;
}

function readErrorFields(res) {
    if (!res || !res.data) {
        return {};
    }
    return res.data.fieldErrors || res.data.errors || {};
}

/**
 * Extracts normalized error metadata from a failed availability API response.
 */
export function extractAvailabilityError(res, fallbackMessage, options = {}) {
    const result = {
        ok: false,
        error: readErrorText(res, fallbackMessage),
    };
    if (options.includeFieldErrors) {
        result.fieldErrors = readErrorFields(res);
    }
    if (options.includeStatus) {
        result.status = res && res.status;
    }
    return result;
}

/**
 * Resolves the authenticated faculty ID or empty string when not a faculty user.
 */
export function resolveFacultyId(user) {
    if (user && user.role === 'faculty') {
        return user.id || '';
    }
    return '';
}

/**
 * Resolves the draft storage key for the current faculty session and draft epoch.
 */
function isFacultyDraftSession(session) {
    if (!session) {
        return false;
    }
    if (session.role !== 'faculty') {
        return false;
    }
    return Boolean(session.id);
}

export function resolveDraftKey(session, draftEpoch) {
    if (!isFacultyDraftSession(session)) {
        return '';
    }
    if (draftEpoch === undefined || draftEpoch === null) {
        return session.id;
    }
    return `${session.id}:${draftEpoch}`;
}

/**
 * Builds the request body for creating or updating a single consultation slot.
 */
export function buildSlotPayload(fields) {
    let campus = fields.campus || '';
    if (fields.mode === 'online') {
        campus = '';
    }
    return {
        date: fields.date,
        start: fields.start,
        end: fields.end,
        mode: fields.mode,
        location: fields.location,
        campus: campus,
    };
}

/**
 * Inserts or updates an appointment record in list by id.
 */
export function upsertAppointment(list, nextAppointment) {
    const exists = list.some(function (item) {
        return item.id === nextAppointment.id;
    });
    if (!exists) {
        return list.concat([nextAppointment]);
    }
    return list.map(function (item) {
        if (item.id === nextAppointment.id) {
            return nextAppointment;
        }
        return item;
    });
}

/**
 * Updates a matching appointment's fields or status in list.
 */
export function patchAppointmentStatus(list, id, updated, status) {
    return list.map(function (appointment) {
        if (appointment.id !== id) {
            return appointment;
        }
        return updated || Object.assign({}, appointment, { status: status });
    });
}

/**
 * Inserts or replaces a slot in prev when id is provided.
 */
export function upsertSlot(prev, savedSlot, id) {
    if (!id) {
        return prev.concat([savedSlot]);
    }
    return prev.map(function (existing) {
        if (existing.id === id) {
            return savedSlot;
        }
        return existing;
    });
}

/**
 * Removes the slot matching id from prev.
 */
export function removeSlotById(prev, id) {
    return prev.filter(function (existing) {
        return existing.id !== id;
    });
}
