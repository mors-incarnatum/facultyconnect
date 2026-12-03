import { getJson, postJson } from './api.js';
import { isFutureSlot } from './clock.js';
import { ACTIVE, isRequestOpen, shouldAutoDecline } from './presentation.js';

export function findSlotById(slots, id) {
    return (slots || []).find(function (slot) {
        return slot.id === id;
    });
}

export function findAppointmentById(appointments, id) {
    return (appointments || []).find(function (appointment) {
        return appointment.id === id;
    });
}

export function isIncompleteAppointment(appointment) {
    if (!appointment) {
        return true;
    }
    if (!appointment.slot) {
        return true;
    }
    return !appointment.faculty;
}

export function findSlotHolder(appointments, slotId) {
    return (appointments || []).find(function (appointment) {
        return appointment.slotId === slotId && ACTIVE.includes(appointment.status);
    }) || null;
}

export function isSlotAvailable(slot, appointments, now) {
    if (!isFutureSlot(slot, now) || !isRequestOpen(slot, now)) {
        return false;
    }
    return !slot.occupied && !findSlotHolder(appointments, slot.id);
}

export function getAvailableSlotsForFaculty(slots, appointments, now, facultyId) {
    return (slots || [])
        .filter(function (slot) {
            return slot.facultyId === facultyId && isSlotAvailable(slot, appointments, now);
        })
        .sort(function (a, b) {
            return (a.date + a.start).localeCompare(b.date + b.start);
        });
}

export function patchAppointmentInList(appointments, id, fields) {
    return appointments.map(function (appointment) {
        if (appointment.id === id) {
            return Object.assign({}, appointment, fields);
        }
        return appointment;
    });
}

function hasDataError(res) {
    if (!res) {
        return false;
    }
    if (!res.data) {
        return false;
    }
    return Boolean(res.data.error);
}

function readErrorMessage(res, fallbackMessage) {
    if (hasDataError(res)) {
        return res.data.error;
    }
    return (res && res.error) || fallbackMessage;
}

function readFieldErrors(res) {
    if (!res || !res.data) {
        return {};
    }
    return res.data.fieldErrors || res.data.errors || {};
}

export function extractApiError(res, fallbackMessage) {
    return {
        error: readErrorMessage(res, fallbackMessage),
        fieldErrors: readFieldErrors(res),
    };
}

function isApiSuccess(res) {
    return Boolean(res && res.ok && res.data && res.data.ok);
}

function slotsOverlapInTime(first, second) {
    if (!first || !second) {
        return false;
    }
    if (first.date !== second.date) {
        return false;
    }
    return first.start < second.end && second.start < first.end;
}

function isConflictingAppointment(appointment, targetSlot, slots, now) {
    if (appointment.slotId === targetSlot.id || !ACTIVE.includes(appointment.status)) {
        return false;
    }
    const existingSlot = findSlotById(slots, appointment.slotId);
    if (!existingSlot || shouldAutoDecline(appointment, existingSlot, now)) {
        return false;
    }
    return slotsOverlapInTime(existingSlot, targetSlot);
}

export function findLocalAppointmentConflict(appointments, slots, targetSlot, now) {
    if (!targetSlot || !Array.isArray(appointments)) {
        return null;
    }
    return appointments.find(function (appointment) {
        return isConflictingAppointment(appointment, targetSlot, slots, now);
    }) || null;
}

export function buildCreateAppointmentPayload(slotId, payload) {
    const details = payload || {};
    const body = {
        slotId: slotId,
        consultationType: details.consultationType,
        topic: details.topic,
        description: details.description,
    };
    if (details.consultationType === 'course-specific') {
        body.courseSectionId = details.courseSectionId;
    } else {
        body.subject = details.subject;
    }
    return body;
}

export function buildTopicPayload(appointment, subject, topic, description) {
    const isCourseSpecific = Boolean(appointment && appointment.consultationType === 'course-specific');
    if (subject && typeof subject === 'object') {
        const payload = Object.assign({}, subject);
        if (isCourseSpecific) {
            delete payload.subject;
        }
        return payload;
    }
    const payload = { topic: topic };
    if (!isCourseSpecific && subject !== undefined) {
        payload.subject = subject;
    }
    if (description !== undefined) {
        payload.description = description;
    }
    return payload;
}

async function refreshFacultyAvailability(slot, syncFacultyAvailability) {
    if (!slot || typeof syncFacultyAvailability !== 'function') {
        return false;
    }
    const profile = await getJson(`/faculty/${encodeURIComponent(slot.facultyId)}`);
    if (!isApiSuccess(profile)) {
        return false;
    }
    syncFacultyAvailability(slot.facultyId, profile.data);
    return true;
}

function resolveBookingFailureReason(res) {
    let reason = '';
    if (res && res.data) {
        reason = res.data.reason;
    }
    if (reason === 'conflict' || reason === 'closed') {
        return reason;
    }
    return 'error';
}

function syncSlotHolder(targetSlot, res, syncCheckedSlot) {
    const hasHolder = Boolean(res && res.data && res.data.holder);
    if (hasHolder && typeof syncCheckedSlot === 'function') {
        syncCheckedSlot(targetSlot, { occupied: true });
    }
    return hasHolder;
}

function resolveFallbackSlot(slot, slotId) {
    if (slot) {
        return slot;
    }
    if (slotId) {
        return { id: slotId };
    }
    return null;
}

export async function recoverBookingConflict({ res, slotId, slot, syncCheckedSlot, syncFacultyAvailability }) {
    const reason = resolveBookingFailureReason(res);
    const extracted = extractApiError(res, 'Unable to submit consultation request.');
    if (reason === 'error') {
        return Object.assign({ ok: false, reason: reason }, extracted);
    }

    const targetSlot = resolveFallbackSlot(slot, slotId);
    const hasHolder = syncSlotHolder(targetSlot, res, syncCheckedSlot);
    const refreshed = await refreshFacultyAvailability(targetSlot, syncFacultyAvailability);
    if (hasHolder || refreshed) {
        return Object.assign({ ok: false, reason: reason }, extracted);
    }
    if (reason === 'conflict') {
        return { ok: false, reason: 'error', error: 'Unable to refresh availability. Please try again.' };
    }
    return Object.assign({ ok: false, reason: reason }, extracted);
}

export async function runAppointmentUpdate({ id, path, payload, fallbackFields, setAppointments, markWorkspaceDataChanged }) {
    const res = await postJson(path, payload);
    if (!isApiSuccess(res)) {
        return Object.assign({ ok: false }, extractApiError(res, 'Unable to update appointment.'));
    }
    if (markWorkspaceDataChanged) {
        markWorkspaceDataChanged();
    }
    const nextFields = res.data.appointment || fallbackFields;
    setAppointments(function (list) {
        return patchAppointmentInList(list, id, nextFields);
    });
    return { ok: true };
}

function filterStudentAppointments(appointments, studentId) {
    return (appointments || []).filter(function (appointment) {
        return appointment.studentId === studentId;
    });
}

function resolveStudentId(user) {
    if (!user || user.role !== 'student') {
        return '';
    }
    return user.id || '';
}

function hasStudentTimeConflict(user, appointments, slots, targetSlot, now) {
    const studentId = resolveStudentId(user);
    if (!studentId) {
        return false;
    }
    const studentAppointments = filterStudentAppointments(appointments, studentId);
    return Boolean(findLocalAppointmentConflict(studentAppointments, slots, targetSlot, now));
}

function appendCreatedAppointment(setAppointments, appointment, markWorkspaceDataChanged) {
    if (markWorkspaceDataChanged) {
        markWorkspaceDataChanged();
    }
    setAppointments(function (list) {
        return list.concat([appointment]);
    });
}

export async function runCreateAppointment({
    request,
    user,
    appointments,
    slots,
    now,
    setAppointments,
    syncFacultyAvailability,
    syncCheckedSlot,
    markWorkspaceDataChanged,
}) {
    let slotId = '';
    if (request) {
        slotId = request.slotId;
    }
    const targetSlot = findSlotById(slots, slotId);

    if (hasStudentTimeConflict(user, appointments, slots, targetSlot, now)) {
        return {
            ok: false,
            reason: 'error',
            error: 'You already have a pending or confirmed consultation during this time.',
        };
    }

    const res = await postJson('/appointments', buildCreateAppointmentPayload(slotId, request));
    if (!isApiSuccess(res)) {
        return recoverBookingConflict({
            res: res,
            slotId: slotId,
            slot: targetSlot,
            syncCheckedSlot: syncCheckedSlot,
            syncFacultyAvailability: syncFacultyAvailability,
        });
    }

    appendCreatedAppointment(setAppointments, res.data.appointment, markWorkspaceDataChanged);
    return { ok: true, id: res.data.id };
}
