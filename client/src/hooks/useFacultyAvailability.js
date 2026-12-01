import { useCallback, useMemo } from 'react';
import { getJson, postJson } from '../utils/api.js';
import { defaultWeeklyHours, intervalsOf } from '../utils/presentation.js';
import { useScheduleDrafts } from './useScheduleDrafts.js';

function serializeSchedule(schedule) {
    return {
        weekly: schedule.weekly.map(function (row) {
            return {
                day: row.day,
                enabled: row.enabled,
                intervals: intervalsOf(row).map(function (interval) {
                    return {
                        start: interval.start,
                        end: interval.end,
                        location: interval.location || row.location || schedule.location || '',
                        campus: interval.campus || row.campus || schedule.campus || '',
                    };
                }),
            };
        }),
        exceptions: schedule.exceptions,
        weeks: schedule.weeks,
        location: schedule.location,
        campus: schedule.campus,
    };
}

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
    user, session, schedules, setSchedules, setSlots, setAppointments, markWorkspaceDataChanged,
}) {
    const draftKey = session && session.role === 'faculty' ? session.id : '';
    const { scheduleDraft, setScheduleDraft } = useScheduleDrafts(draftKey);

    const loadConsultationDetails = useCallback(async function (id) {
        if (!id) {
            return null;
        }
        const res = await getJson(`/faculty/consultations/${encodeURIComponent(id)}`);
        if (!res.ok || !res.data || !res.data.ok || !res.data.appointment) {
            return null;
        }
        const nextAppointment = res.data.appointment;
        if (markWorkspaceDataChanged) markWorkspaceDataChanged();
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
    }, [setAppointments, markWorkspaceDataChanged]);

    const refreshFacultyAvailability = useCallback(async function () {
        const fid = user && user.role === 'faculty' ? user.id : '';
        if (!fid) return { ok: false, error: 'Sign in as faculty to load availability.' };
        const res = await getJson('/faculty/availability');
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to load faculty availability.',
                status: res.status,
            };
        }
        if (markWorkspaceDataChanged) markWorkspaceDataChanged();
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
    }, [user, setSlots, setSchedules, markWorkspaceDataChanged]);

    const updateFacultyStatus = useCallback(async function (id, status) {
        const res = await postJson(`/faculty/consultations/${encodeURIComponent(id)}/status`, {
            status: status,
        });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to update consultation status.',
                fieldErrors: (res.data && (res.data.fieldErrors || res.data.errors)) || {},
            };
        }
        if (markWorkspaceDataChanged) markWorkspaceDataChanged();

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
    }, [setAppointments, markWorkspaceDataChanged]);

    const saveFacultySlot = useCallback(async function (fields, id) {
        const endpoint = id ? `/faculty/slots/${encodeURIComponent(id)}` : '/faculty/slots';
        const res = await postJson(endpoint, {
            date: fields.date,
            start: fields.start,
            end: fields.end,
            mode: fields.mode,
            location: fields.location,
            campus: fields.mode === 'online' ? '' : (fields.campus || ''),
        });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to save consultation slot.',
                fieldErrors: (res.data && (res.data.fieldErrors || res.data.errors)) || {},
            };
        }

        if (markWorkspaceDataChanged) markWorkspaceDataChanged();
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
    }, [setSlots, markWorkspaceDataChanged]);

    const removeFacultySlot = useCallback(async function (id) {
        const res = await postJson(`/faculty/slots/${encodeURIComponent(id)}/remove`, {});
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to remove consultation slot.',
            };
        }

        if (markWorkspaceDataChanged) markWorkspaceDataChanged();
        setSlots(function (prev) {
            return prev.filter(function (existing) {
                return existing.id !== id;
            });
        });
        return { ok: true, slot: res.data.slot };
    }, [setSlots, markWorkspaceDataChanged]);

    const saveFacultySchedule = useCallback(async function (schedule) {
        const facultyId = user && user.role === 'faculty' ? user.id : '';
        const res = await postJson('/faculty/schedule', { schedule: serializeSchedule(schedule) });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to publish weekly schedule.',
                fieldErrors: (res.data && (res.data.fieldErrors || res.data.errors)) || {},
            };
        }

        if (markWorkspaceDataChanged) markWorkspaceDataChanged();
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
    }, [user, setSlots, setSchedules, setScheduleDraft, markWorkspaceDataChanged]);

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
