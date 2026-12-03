import { useCallback, useMemo } from 'react';
import { getJson, postJson } from '../utils/api.js';
import {
    buildDefaultFacultySchedule,
    buildSlotPayload,
    extractAvailabilityError,
    isAvailabilitySuccess,
    mergeFacultySlots,
    normalizeScheduleDoc,
    patchAppointmentStatus,
    removeSlotById,
    resolveDraftKey,
    resolveFacultyId,
    serializeSchedule,
    upsertAppointment,
    upsertSlot,
} from '../utils/availabilityHelpers.js';
import { useScheduleDrafts } from './useScheduleDrafts.js';

function useConsultationActions({ setAppointments, markWorkspaceDataChanged }) {
    const loadConsultationDetails = useCallback(async function (id) {
        if (!id) {
            return null;
        }
        const res = await getJson(`/faculty/consultations/${encodeURIComponent(id)}`);
        if (!isAvailabilitySuccess(res) || !res.data.appointment) {
            return null;
        }
        const nextAppointment = res.data.appointment;
        if (markWorkspaceDataChanged) {
            markWorkspaceDataChanged();
        }
        setAppointments(function (list) {
            return upsertAppointment(list, nextAppointment);
        });
        return nextAppointment;
    }, [setAppointments, markWorkspaceDataChanged]);

    const updateFacultyStatus = useCallback(async function (id, status) {
        const res = await postJson(`/faculty/consultations/${encodeURIComponent(id)}/status`, {
            status: status,
        });
        if (!isAvailabilitySuccess(res)) {
            return extractAvailabilityError(res, 'Unable to update consultation status.', {
                includeFieldErrors: true,
            });
        }
        if (markWorkspaceDataChanged) {
            markWorkspaceDataChanged();
        }
        const updated = res.data.appointment;
        setAppointments(function (list) {
            return patchAppointmentStatus(list, id, updated, status);
        });
        return { ok: true };
    }, [setAppointments, markWorkspaceDataChanged]);

    return {
        loadConsultationDetails: loadConsultationDetails,
        updateFacultyStatus: updateFacultyStatus,
    };
}

function useSlotActions({ setSlots, markWorkspaceDataChanged }) {
    const saveFacultySlot = useCallback(async function (fields, id) {
        let endpoint = '/faculty/slots';
        if (id) {
            endpoint = `/faculty/slots/${encodeURIComponent(id)}`;
        }
        const res = await postJson(endpoint, buildSlotPayload(fields));
        if (!isAvailabilitySuccess(res)) {
            return extractAvailabilityError(res, 'Unable to save consultation slot.', {
                includeFieldErrors: true,
            });
        }
        if (markWorkspaceDataChanged) {
            markWorkspaceDataChanged();
        }
        const savedSlot = res.data.slot;
        setSlots(function (prev) {
            return upsertSlot(prev, savedSlot, id);
        });
        return { ok: true, id: res.data.id, slot: savedSlot };
    }, [setSlots, markWorkspaceDataChanged]);

    const removeFacultySlot = useCallback(async function (id) {
        const res = await postJson(`/faculty/slots/${encodeURIComponent(id)}/remove`, {});
        if (!isAvailabilitySuccess(res)) {
            return extractAvailabilityError(res, 'Unable to remove consultation slot.');
        }
        if (markWorkspaceDataChanged) {
            markWorkspaceDataChanged();
        }
        setSlots(function (prev) {
            return removeSlotById(prev, id);
        });
        return { ok: true, slot: res.data.slot };
    }, [setSlots, markWorkspaceDataChanged]);

    return {
        saveFacultySlot: saveFacultySlot,
        removeFacultySlot: removeFacultySlot,
    };
}

function useScheduleActions({ user, setSchedules, setSlots, setScheduleDraft, markWorkspaceDataChanged }) {
    const refreshFacultyAvailability = useCallback(async function () {
        const fid = resolveFacultyId(user);
        if (!fid) {
            return { ok: false, error: 'Sign in as faculty to load availability.' };
        }
        const res = await getJson('/faculty/availability');
        if (!isAvailabilitySuccess(res)) {
            return extractAvailabilityError(res, 'Unable to load faculty availability.', {
                includeStatus: true,
            });
        }
        if (markWorkspaceDataChanged) {
            markWorkspaceDataChanged();
        }
        if (res.data.schedule) {
            const normalized = normalizeScheduleDoc(res.data.schedule);
            setSchedules(function (current) {
                return Object.assign({}, current, { [fid]: normalized });
            });
        }
        if (Array.isArray(res.data.slots)) {
            setSlots(function (prev) {
                return mergeFacultySlots(prev, res.data.slots, fid, false);
            });
        }
        return { ok: true, schedule: res.data.schedule || null, slots: res.data.slots || [] };
    }, [user, setSlots, setSchedules, markWorkspaceDataChanged]);

    const saveFacultySchedule = useCallback(async function (schedule) {
        const facultyId = resolveFacultyId(user);
        const res = await postJson('/faculty/schedule', { schedule: serializeSchedule(schedule) });
        if (!isAvailabilitySuccess(res)) {
            return extractAvailabilityError(res, 'Unable to publish weekly schedule.', {
                includeFieldErrors: true,
            });
        }
        if (markWorkspaceDataChanged) {
            markWorkspaceDataChanged();
        }
        const data = res.data;
        if (Array.isArray(data.slots)) {
            setSlots(function (prev) {
                return mergeFacultySlots(prev, data.slots, facultyId, false);
            });
        }
        if (data.schedule && facultyId) {
            setSchedules(function (current) {
                return Object.assign({}, current, { [facultyId]: data.schedule });
            });
        }
        setScheduleDraft(null);
        return { ok: true };
    }, [user, setSlots, setSchedules, setScheduleDraft, markWorkspaceDataChanged]);

    return {
        refreshFacultyAvailability: refreshFacultyAvailability,
        saveFacultySchedule: saveFacultySchedule,
    };
}

/**
 * Manages faculty availability schedules, single slots, consultation actions, and schedule drafts.
 */
export function useFacultyAvailability({
    user, session, schedules, setSchedules, setSlots, setAppointments, markWorkspaceDataChanged, draftEpoch,
}) {
    const draftKey = resolveDraftKey(session, draftEpoch);
    const { scheduleDraft, setScheduleDraft } = useScheduleDrafts(draftKey);

    const consultationActions = useConsultationActions({
        setAppointments: setAppointments,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
    });
    const slotActions = useSlotActions({
        setSlots: setSlots,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
    });
    const scheduleActions = useScheduleActions({
        user: user,
        setSchedules: setSchedules,
        setSlots: setSlots,
        setScheduleDraft: setScheduleDraft,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
    });

    const facultySchedule = useMemo(function () {
        if (user && schedules[user.id]) {
            return schedules[user.id];
        }
        return buildDefaultFacultySchedule(user);
    }, [user, schedules]);

    return useMemo(function () {
        return {
            schedules: schedules,
            setSchedules: setSchedules,
            scheduleDraft: scheduleDraft,
            setScheduleDraft: setScheduleDraft,
            facultySchedule: facultySchedule,
            loadConsultationDetails: consultationActions.loadConsultationDetails,
            refreshFacultyAvailability: scheduleActions.refreshFacultyAvailability,
            updateFacultyStatus: consultationActions.updateFacultyStatus,
            saveFacultySlot: slotActions.saveFacultySlot,
            removeFacultySlot: slotActions.removeFacultySlot,
            saveFacultySchedule: scheduleActions.saveFacultySchedule,
        };
    }, [
        schedules,
        setSchedules,
        scheduleDraft,
        setScheduleDraft,
        facultySchedule,
        consultationActions.loadConsultationDetails,
        consultationActions.updateFacultyStatus,
        slotActions.saveFacultySlot,
        slotActions.removeFacultySlot,
        scheduleActions.refreshFacultyAvailability,
        scheduleActions.saveFacultySchedule,
    ]);
}
