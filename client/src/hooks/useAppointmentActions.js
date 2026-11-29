import { useCallback, useMemo } from 'react';
import { getJson, postJson } from '../utils/api.js';
import { ACTIVE, isRequestOpen, shouldAutoDecline } from '../utils/presentation.js';
import { isFutureSlot } from '../utils/clock.js';

export function useAppointmentActions({ user, appointments, setAppointments, slots, now, syncFacultyAvailability, syncCheckedSlot }) {
    const getSlot = useCallback(function (id) {
        return slots.find(function (slot) {
            return slot.id === id;
        });
    }, [slots]);

    const getAppointment = useCallback(function (id) {
        return appointments.find(function (appointment) {
            return appointment.id === id;
        });
    }, [appointments]);

    const holderOf = useCallback(function (slotId) {
        return appointments.find(function (appointment) {
            return appointment.slotId === slotId && ACTIVE.includes(appointment.status);
        }) || null;
    }, [appointments]);

    const isAvailable = useCallback(function (slot) {
        return isFutureSlot(slot, now) && isRequestOpen(slot, now) && !holderOf(slot.id);
    }, [now, holderOf]);

    const availableSlotsFor = useCallback(function (facultyId) {
        return slots
            .filter(function (slot) {
                return slot.facultyId === facultyId && isAvailable(slot);
            })
            .sort(function (a, b) {
                return (a.date + a.start).localeCompare(b.date + b.start);
            });
    }, [slots, isAvailable]);

    const updateAppointmentState = useCallback(function (id, fields) {
        setAppointments(function (list) {
            return list.map(function (appointment) {
                if (appointment.id === id) {
                    return Object.assign({}, appointment, fields);
                }
                return appointment;
            });
        });
    }, [setAppointments]);

    const postAppointmentUpdate = useCallback(async function (id, path, payload, fallbackFields) {
        const res = await postJson(path, payload);
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to update appointment.',
            };
        }
        updateAppointmentState(id, res.data.appointment || fallbackFields);
        return { ok: true };
    }, [updateAppointmentState]);

    const createAppointment = useCallback(async function ({ studentId, slotId, subject, topic, description }) {
        async function refreshAvailability(slot) {
            if (!slot) return false;
            const profile = await getJson(`/faculty/${encodeURIComponent(slot.facultyId)}`);
            if (!profile.ok || !profile.data || !profile.data.ok) return false;
            syncFacultyAvailability(slot.facultyId, profile.data);
            return true;
        }
        const effectiveStudentId = studentId || (user ? user.id : '');
        const queryString = new URLSearchParams({ slotId: slotId, studentId: effectiveStudentId }).toString();
        const checkRes = await getJson(`/getCheckSlot?${queryString}`);
        if (!checkRes.ok || !checkRes.data) {
            return {
                ok: false,
                reason: 'error',
                error: checkRes.error || 'Unable to verify slot availability.',
            };
        }

        if (!checkRes.data.available) {
            const slot = checkRes.data.slot || getSlot(slotId);
            if (!checkRes.data.slot || !isFutureSlot(slot, now) || !isRequestOpen(slot, now)) {
                await refreshAvailability(slot);
                return { ok: false, reason: 'closed' };
            }
            if (checkRes.data.holder) syncCheckedSlot(slot, checkRes.data.holder);
            if (!await refreshAvailability(slot) && !checkRes.data.holder) {
                return { ok: false, reason: 'error', error: 'Unable to refresh availability. Please try again.' };
            }
            return { ok: false, reason: 'conflict' };
        }

        const targetSlot = checkRes.data.slot || getSlot(slotId);
        const hasLocalConflict = Boolean(effectiveStudentId) && appointments.some(function (a) {
            if (a.studentId !== effectiveStudentId || a.slotId === slotId || !ACTIVE.includes(a.status)) {
                return false;
            }
            const existingSlot = getSlot(a.slotId);
            return Boolean(
                existingSlot
                && targetSlot
                && !shouldAutoDecline(a, existingSlot, now)
                && existingSlot.date === targetSlot.date
                && existingSlot.start < targetSlot.end
                && targetSlot.start < existingSlot.end
            );
        });
        if (checkRes.data.studentConflict === true || hasLocalConflict) {
            return {
                ok: false,
                reason: 'error',
                error: 'You already have a pending or confirmed consultation during this time.',
            };
        }

        const res = await postJson('/appointments', {
            studentId: effectiveStudentId || undefined,
            slotId: slotId,
            subject: subject,
            topic: topic,
            description: description,
        });
        if (!res.ok || !res.data || !res.data.ok) {
            const reason = res.ok && res.data && ['conflict', 'closed'].includes(res.data.reason)
                ? res.data.reason : 'error';
            if (reason === 'conflict' || reason === 'closed') {
                const slot = getSlot(slotId);
                if (res.data.holder) syncCheckedSlot(slot, res.data.holder);
                const refreshed = await refreshAvailability(slot);
                if (reason === 'conflict' && !refreshed && !res.data.holder) {
                    return { ok: false, reason: 'error', error: 'Unable to refresh availability. Please try again.' };
                }
            }
            return {
                ok: false,
                reason: reason,
                error: (res.data && res.data.error) || res.error || 'Unable to submit consultation request.',
            };
        }

        setAppointments(function (list) {
            return list.concat([res.data.appointment]);
        });
        return { ok: true, id: res.data.id };
    }, [appointments, getSlot, now, setAppointments, user, syncFacultyAvailability, syncCheckedSlot]);

    const updateTopic = useCallback(function (id, fields) {
        const payload = Object.assign({}, fields, { studentId: user ? user.id : undefined });
        return postAppointmentUpdate(id, `/appointments/${encodeURIComponent(id)}/topic`, payload, fields);
    }, [postAppointmentUpdate, user]);

    const deleteTopic = useCallback(function (id) {
        const payload = { studentId: user ? user.id : undefined };
        return postAppointmentUpdate(
            id,
            `/appointments/${encodeURIComponent(id)}/delete-topic`,
            payload,
            { topic: null, description: null }
        );
    }, [postAppointmentUpdate, user]);

    const setStatus = useCallback(function (id, status) {
        const payload = {
            status: status,
            studentId: user ? user.id : undefined,
        };
        return postAppointmentUpdate(
            id,
            `/appointments/${encodeURIComponent(id)}/cancel`,
            payload,
            { status: status }
        );
    }, [postAppointmentUpdate, user]);

    return useMemo(function () {
        return {
            getSlot: getSlot,
            getAppointment: getAppointment,
            holderOf: holderOf,
            isAvailable: isAvailable,
            availableSlotsFor: availableSlotsFor,
            createAppointment: createAppointment,
            updateTopic: updateTopic,
            deleteTopic: deleteTopic,
            setStatus: setStatus,
        };
    }, [
        getSlot,
        getAppointment,
        holderOf,
        isAvailable,
        availableSlotsFor,
        createAppointment,
        updateTopic,
        deleteTopic,
        setStatus,
    ]);
}
