import { useCallback, useMemo } from 'react';
import {
    buildTopicPayload,
    findAppointmentById,
    findSlotById,
    findSlotHolder,
    getAvailableSlotsForFaculty,
    isSlotAvailable,
    runAppointmentUpdate,
    runCreateAppointment,
} from '../utils/appointmentHelpers.js';

export function useAppointmentActions({
    user, appointments, setAppointments, slots, now,
    syncFacultyAvailability, syncCheckedSlot, markWorkspaceDataChanged,
}) {
    const getSlot = useCallback((id) => findSlotById(slots, id), [slots]);
    const getAppointment = useCallback((id) => findAppointmentById(appointments, id), [appointments]);
    const holderOf = useCallback((slotId) => findSlotHolder(appointments, slotId), [appointments]);
    const isAvailable = useCallback((slot) => isSlotAvailable(slot, appointments, now), [appointments, now]);
    const availableSlotsFor = useCallback(
        (facultyId) => getAvailableSlotsForFaculty(slots, appointments, now, facultyId),
        [slots, appointments, now]
    );

    const postAppointmentUpdate = useCallback((id, path, payload, fallbackFields) => runAppointmentUpdate({
        id: id,
        path: path,
        payload: payload,
        fallbackFields: fallbackFields,
        setAppointments: setAppointments,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
    }), [setAppointments, markWorkspaceDataChanged]);

    const createAppointment = useCallback((request) => runCreateAppointment({
        request: request,
        user: user,
        appointments: appointments,
        slots: slots,
        now: now,
        setAppointments: setAppointments,
        syncFacultyAvailability: syncFacultyAvailability,
        syncCheckedSlot: syncCheckedSlot,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
    }), [appointments, slots, now, setAppointments, user, syncFacultyAvailability, syncCheckedSlot, markWorkspaceDataChanged]);

    const updateTopic = useCallback(function (id, fields) {
        const payload = buildTopicPayload(getAppointment(id), fields);
        return postAppointmentUpdate(id, `/appointments/${encodeURIComponent(id)}/topic`, payload, payload);
    }, [getAppointment, postAppointmentUpdate]);

    const deleteTopic = useCallback((id) => postAppointmentUpdate(
        id,
        `/appointments/${encodeURIComponent(id)}/delete-topic`,
        {},
        { topic: null, description: null }
    ), [postAppointmentUpdate]);

    const cancelAppointment = useCallback((id) => postAppointmentUpdate(
        id,
        `/appointments/${encodeURIComponent(id)}/cancel`,
        {},
        { status: 'cancelled' }
    ), [postAppointmentUpdate]);

    return useMemo(() => ({
        getSlot,
        getAppointment,
        holderOf,
        isAvailable,
        availableSlotsFor,
        createAppointment,
        updateTopic,
        deleteTopic,
        cancelAppointment,
    }), [getSlot, getAppointment, holderOf, isAvailable, availableSlotsFor, createAppointment, updateTopic, deleteTopic, cancelAppointment]);
}
