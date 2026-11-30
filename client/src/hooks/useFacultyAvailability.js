import { useCallback, useMemo } from 'react';
import { getJson, postJson } from '../utils/api.js';
import { defaultWeeklyHours } from '../utils/presentation.js';
import { useScheduleDrafts } from './useScheduleDrafts.js';

function mergeFacultySlots(prev, nextSlots, facultyId, isFullSnapshot) {
    if (isFullSnapshot || !facultyId) {
        return nextSlots;
    }
    return prev
        .filter(function (s) {
            return s.facultyId !== facultyId;
        })
        .concat(nextSlots.filter(function (s) {
            return s.facultyId === facultyId;
        }));
}

export function useFacultyAvailability({
    user, session, schedules, setSchedules, setSlots, setAppointments,
}) {
    const draftKey = session && session.role === 'faculty' ? session.id : '';
    const { scheduleDraft, setScheduleDraft } = useScheduleDrafts(draftKey);

    const loadConsultationDetails = useCallback(async function (id) {
        if (!id) {
            return null;
        }
        const facultyId = user && user.role === 'faculty' ? user.id : '';
        const suffix = facultyId ? `?facultyId=${encodeURIComponent(facultyId)}` : '';
        const res = await getJson(`/faculty/consultations/${encodeURIComponent(id)}${suffix}`);
        if (!res.ok || !res.data || !res.data.ok || !res.data.appointment) {
            return null;
        }
        const nextAppointment = res.data.appointment;
        setAppointments(function (list) {
            const exists = list.some(function (item) {
                return item.id === nextAppointment.id;
            });
            if (exists) {
                return list.map(function (item) {
                    return item.id === nextAppointment.id ? nextAppointment : item;
                });
            }
            return list.concat([nextAppointment]);
        });
        return nextAppointment;
    }, [setAppointments, user]);

    const refreshFacultyAvailability = useCallback(async function (targetFacultyId) {
        const fid = targetFacultyId || (user ? user.id : '');
        if (!fid) {
            return { ok: false, error: 'Faculty ID is required.' };
        }
        const res = await getJson(`/faculty/availability?facultyId=${encodeURIComponent(fid)}`);
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to load faculty availability.',
            };
        }
        if (res.data.schedule) {
            const doc = res.data.schedule;
            setSchedules(function (s) {
                return Object.assign({}, s, {
                    [fid]: {
                        weekly: doc.weekly,
                        exceptions: doc.exceptions || [],
                        location: doc.location,
                        campus: doc.campus || 'Manila',
                        weeks: doc.weeks || 4,
                    },
                });
            });
        }
        if (Array.isArray(res.data.slots)) {
            setSlots(function (prev) {
                return mergeFacultySlots(prev, res.data.slots, fid, false);
            });
        }
        return { ok: true, schedule: res.data.schedule || null, slots: res.data.slots || [] };
    }, [user, setSlots, setSchedules]);

    const updateFacultyStatus = useCallback(async function (id, status) {
        const res = await postJson(`/faculty/consultations/${encodeURIComponent(id)}/status`, {
            status: status,
            facultyId: user ? user.id : undefined,
        });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to update consultation status.',
            };
        }

        const updated = res.data.appointment;
        setAppointments(function (list) {
            return list.map(function (appointment) {
                if (appointment.id === id) {
                    return updated || Object.assign({}, appointment, { status: status });
                }
                return appointment;
            });
        });
        return { ok: true };
    }, [user, setAppointments]);

    const saveFacultySlot = useCallback(async function (fields, id) {
        const endpoint = id ? `/faculty/slots/${encodeURIComponent(id)}` : '/faculty/slots';
        const res = await postJson(endpoint, {
            facultyId: user ? user.id : undefined,
            date: fields.date,
            start: fields.start,
            end: fields.end,
            mode: fields.mode,
            location: fields.location,
            campus: fields.mode === 'online' ? '' : (fields.campus || ''),
            source: fields.source,
        });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to save consultation slot.',
            };
        }

        const savedSlot = res.data.slot;
        setSlots(function (prev) {
            if (id) {
                return prev.map(function (existing) {
                    return existing.id === id ? savedSlot : existing;
                });
            }
            return prev.concat([savedSlot]);
        });
        return { ok: true, id: res.data.id, slot: savedSlot };
    }, [user, setSlots]);

    const removeFacultySlot = useCallback(async function (id) {
        const res = await postJson(`/faculty/slots/${encodeURIComponent(id)}/remove`, {
            facultyId: user ? user.id : undefined,
        });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to remove consultation slot.',
            };
        }

        setSlots(function (prev) {
            return prev.filter(function (existing) {
                return existing.id !== id;
            });
        });
        return { ok: true, slot: res.data.slot };
    }, [user, setSlots]);

    const saveFacultySchedule = useCallback(async function (schedule) {
        const facultyId = user ? user.id : undefined;
        const res = await postJson('/faculty/schedule', {
            facultyId: facultyId,
            schedule: schedule,
        });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to publish weekly schedule.',
            };
        }

        const data = res.data;
        if (Array.isArray(data.slots)) {
            setSlots(function (prev) {
                return mergeFacultySlots(prev, data.slots, facultyId, false);
            });
        }
        if (data.schedule && facultyId) {
            setSchedules(function (s) {
                return Object.assign({}, s, { [facultyId]: data.schedule });
            });
        }
        setScheduleDraft(null);
        return { ok: true };
    }, [user, setSlots, setSchedules, setScheduleDraft]);

    const facultySchedule = useMemo(function () {
        if (user && schedules[user.id]) {
            return schedules[user.id];
        }
        const defaultOffice = (user && user.office) || '';
        const defaultCampus = (user && user.campus) || 'Manila';
        return {
            weekly: defaultWeeklyHours(defaultOffice, defaultCampus),
            exceptions: [],
            location: defaultOffice,
            campus: defaultCampus,
            weeks: 4,
        };
    }, [user, schedules]);

    return useMemo(function () {
        return {
            schedules: schedules,
            setSchedules: setSchedules,
            scheduleDraft: scheduleDraft,
            setScheduleDraft: setScheduleDraft,
            facultySchedule: facultySchedule,
            loadConsultationDetails: loadConsultationDetails,
            refreshFacultyAvailability: refreshFacultyAvailability,
            updateFacultyStatus: updateFacultyStatus,
            saveFacultySlot: saveFacultySlot,
            removeFacultySlot: removeFacultySlot,
            saveFacultySchedule: saveFacultySchedule,
        };
    }, [
        schedules,
        setSchedules,
        scheduleDraft,
        setScheduleDraft,
        facultySchedule,
        loadConsultationDetails,
        refreshFacultyAvailability,
        updateFacultyStatus,
        saveFacultySlot,
        removeFacultySlot,
        saveFacultySchedule,
    ]);
}
