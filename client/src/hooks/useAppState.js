import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getJson, postJson } from '../utils/api.js';
import { applyAutoDecline } from '../utils/presentation.js';
import { findClassScheduleConflict, getAllowedFacultyIds, getEnrolledSections } from '../utils/enrollment.js';
import { localDate } from '../utils/clock.js';
import { useAccounts } from './useAccounts.js';
import { useAppointmentActions } from './useAppointmentActions.js';
import { useClock } from './useClock.js';
import { useFacultyAvailability } from './useFacultyAvailability.js';

function mergeAppointmentsList(list, incoming) {
    const updates = new Map(incoming.map(function (appointment) {
        return [appointment.id, appointment];
    }));
    const merged = list.map(function (appointment) {
        const update = updates.get(appointment.id);
        updates.delete(appointment.id);
        return update || appointment;
    });
    return merged.concat(Array.from(updates.values()));
}

export function useAppState() {
    const now = useClock();
    const today = localDate(now);
    const [slots, setSlots] = useState([]);
    const [rawAppointments, setAppointments] = useState([]);
    const [schedules, setSchedules] = useState({});
    const [courseSections, setCourseSections] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [signInHydrationFailed, setSignInHydrationFailed] = useState(false);

    const appointments = useMemo(function () {
        return applyAutoDecline(rawAppointments, slots, now);
    }, [rawAppointments, slots, now]);
    const [selection, setSelection] = useState({ facultyId: null, slotId: null });
    const [feedback, setFeedback] = useState('');

    const clearDraftRef = useRef(null);
    const signInRef = useRef(null);
    const workspaceControllerRef = useRef(null);
    const workspaceRefreshRef = useRef(null);
    const workspaceHydratedRef = useRef(null);
    const setFacultyRef = useRef(null);
    const setStudentsRef = useRef(null);
    const handleSignInProxy = useCallback(async function (signedInUser, role) {
        if (signInRef.current) {
            return signInRef.current(signedInUser, role);
        }
    }, []);
    const handleSignOut = useCallback(function () {
        setSignInHydrationFailed(false);
        if (workspaceControllerRef.current) {
            workspaceControllerRef.current.abort();
            workspaceControllerRef.current = null;
        }
        if (clearDraftRef.current) {
            clearDraftRef.current(null);
        }
        setSlots([]);
        setAppointments([]);
        setSchedules({});
        setCourseSections([]);
        if (setFacultyRef.current) {
            setFacultyRef.current([]);
        }
        if (setStudentsRef.current) {
            setStudentsRef.current([]);
        }
    }, []);

    const onFacultyRegistered = useCallback(function (facultyId, schedule) {
        setSchedules(current => ({ ...current, [facultyId]: schedule }));
    }, []);

    const accounts = useAccounts({
        setSelection: setSelection,
        onSignIn: handleSignInProxy,
        onSignOut: handleSignOut,
        onFacultyRegistered: onFacultyRegistered,
    });
    const faculty = accounts.faculty;
    const students = accounts.students;
    const setFaculty = accounts.setFaculty;
    const setStudents = accounts.setStudents;
    const user = accounts.user;
    const session = accounts.session;
    setFacultyRef.current = setFaculty;
    setStudentsRef.current = setStudents;

    const getFaculty = useCallback(function (id) {
        return faculty.find(function (f) {
            return f.id === id;
        });
    }, [faculty]);

    const getStudent = useCallback(function (id) {
        return students.find(function (s) {
            return s.id === id;
        });
    }, [students]);

    const syncFacultyAvailability = useCallback(function (facultyId, data) {
        if (!data || !Array.isArray(data.slots)) {
            return;
        }
        if (data.faculty && data.faculty.id === facultyId) {
            setFaculty(list => list.filter(person => person.id !== facultyId).concat(data.faculty));
        }
        const occupiedIds = new Set((Array.isArray(data.occupiedSlots) ? data.occupiedSlots : []).map(function (entry) {
            return typeof entry === 'string' ? entry : entry && entry.slotId;
        }).filter(Boolean));
        setSlots(function (list) {
            return list.filter(function (slot) {
                return slot.facultyId !== facultyId;
            }).concat(data.slots.map(function (slot) {
                return Object.assign({}, slot, { occupied: occupiedIds.has(slot.id) });
            }));
        });
    }, [setFaculty]);

    const currentUserId = user && user.id;
    const syncCheckedSlot = useCallback(function (slot, holder) {
        if (!slot) return;
        setSlots(function (list) {
            const nextSlot = Object.assign({}, slot, { occupied: Boolean(holder && (holder.occupied || holder.slotId === slot.id)) });
            return list.filter(function (item) { return item.id !== slot.id; }).concat(nextSlot);
        });
        if (holder && holder.studentId && currentUserId && holder.studentId === currentUserId) {
            setAppointments(function (list) {
                return list.filter(function (item) { return item.id !== holder.id; }).concat(holder);
            });
        }
    }, [currentUserId]);

    const appointmentActions = useAppointmentActions({
        user: user,
        appointments: appointments,
        setAppointments: setAppointments,
        slots: slots,
        now: now,
        syncFacultyAvailability: syncFacultyAvailability,
        syncCheckedSlot: syncCheckedSlot,
    });

    const availability = useFacultyAvailability({
        schedules: schedules,
        setSchedules: setSchedules,
        user: user,
        session: session,
        setSlots: setSlots,
        setAppointments: setAppointments,
    });
    clearDraftRef.current = availability.setScheduleDraft;

    const sessionRef = useRef(session);
    sessionRef.current = session;
    const signOut = accounts.signOut;

    const applyStudentWorkspace = useCallback(function (data) {
        if (!data) {
            return;
        }
        if (data.student) {
            setStudents([data.student]);
        }
        if (Array.isArray(data.faculty)) {
            setFaculty(data.faculty);
        }
        if (Array.isArray(data.slots)) {
            setSlots(data.slots);
        }
        if (Array.isArray(data.appointments)) {
            setAppointments(data.appointments);
        }
        if (Array.isArray(data.courseSections)) {
            setCourseSections(data.courseSections);
        }
    }, [setFaculty, setStudents]);

    const applyFacultyWorkspace = useCallback(function (data) {
        if (!data) {
            return;
        }
        if (data.faculty) {
            setFaculty([data.faculty]);
        }
        if (Array.isArray(data.students)) {
            setStudents(data.students);
        }
        if (Array.isArray(data.slots)) {
            setSlots(data.slots);
        }
        if (Array.isArray(data.appointments)) {
            setAppointments(data.appointments);
        }
        if (data.faculty && data.faculty.id && data.schedule) {
            setSchedules(function (current) {
                return Object.assign({}, current, { [data.faculty.id]: data.schedule });
            });
        }
    }, [setFaculty, setStudents]);

    const refreshWorkspace = useCallback(async function (overrideUser, overrideRole, options) {
        const blocking = Boolean(options && options.blocking);
        const currentSession = sessionRef.current;
        const targetId = (overrideUser && overrideUser.id) || (currentSession && currentSession.id) || '';
        const targetRole = overrideRole || (overrideUser && overrideUser.role) || (currentSession && currentSession.role) || '';

        if (!targetId || !targetRole) {
            if (blocking) {
                setLoading(false);
            }
            return { ok: true };
        }
        if (blocking) {
            setLoading(true);
            setLoadError('');
        }

        const refreshKey = `${targetRole}:${targetId}`;
        if (!blocking && workspaceHydratedRef.current && workspaceHydratedRef.current.key === refreshKey
            && Date.now() - workspaceHydratedRef.current.at < 750) {
            return { ok: true, deduped: true };
        }
        if (workspaceRefreshRef.current && workspaceRefreshRef.current.key === refreshKey) {
            return workspaceRefreshRef.current.promise;
        }
        if (workspaceControllerRef.current) workspaceControllerRef.current.abort();
        const controller = new AbortController();
        workspaceControllerRef.current = controller;

        const endpoint = targetRole === 'student'
            ? `/student/workspace?studentId=${encodeURIComponent(targetId)}`
            : `/faculty/workspace?facultyId=${encodeURIComponent(targetId)}`;

        const request = getJson(endpoint, { signal: controller.signal });
        const refreshPromise = request.then(async function (res) {
        if (res.aborted) {
            return { ok: false, aborted: true };
        }

        if (!res.ok || !res.data || !res.data.ok) {
            if (res.status === 404) {
                signOut();
                if (blocking) {
                    setLoading(false);
                }
                return { ok: false, error: (res.data && res.data.error) || 'Account not found.' };
            }
            const errMsg = (res.data && res.data.error) || res.error || 'Failed to load workspace data from the database.';
            if (blocking) {
                setLoadError(errMsg);
                setLoading(false);
            }
            return { ok: false, error: errMsg };
        }

        if (targetRole === 'student') {
            applyStudentWorkspace(res.data);
        } else {
            applyFacultyWorkspace(res.data);
        }

        if (blocking) {
            workspaceHydratedRef.current = { key: refreshKey, at: Date.now() };
            setLoadError('');
            setLoading(false);
        }
        return { ok: true, data: res.data };
        });
        workspaceRefreshRef.current = { key: refreshKey, promise: refreshPromise };
        refreshPromise.finally(function () {
            if (workspaceRefreshRef.current && workspaceRefreshRef.current.promise === refreshPromise) workspaceRefreshRef.current = null;
        });
        return refreshPromise;
    }, [applyStudentWorkspace, applyFacultyWorkspace, signOut]);

    const handleSignIn = useCallback(async function (signedInUser, role) {
        // Keep the login page available if its first workspace load fails.
        setSignInHydrationFailed(true);
        const result = await refreshWorkspace(signedInUser, role, { blocking: true });
        if (result.ok || result.aborted) {
            setSignInHydrationFailed(false);
        }
        return result;
    }, [refreshWorkspace]);
    signInRef.current = handleSignIn;

    const reload = useCallback(async function () {
        const currentSession = sessionRef.current;
        if (!currentSession || !currentSession.id) {
            setLoadError('');
            setLoading(false);
            return { ok: false, error: 'No signed-in identity is available.' };
        }

        if (workspaceControllerRef.current) {
            workspaceControllerRef.current.abort();
        }
        const controller = new AbortController();
        workspaceControllerRef.current = controller;

        setLoading(true);
        setLoadError('');

        const userRes = await getJson(`/users/${encodeURIComponent(currentSession.id)}`, {
            signal: controller.signal,
        });
        if (userRes.aborted) {
            return { ok: false, aborted: true };
        }

        if (!userRes.ok || !userRes.data || !userRes.data.ok || !userRes.data.user) {
            if (userRes.status === 404) {
                signOut();
                setLoading(false);
                return { ok: false, error: 'Account not found.' };
            }
            setLoadError((userRes.data && userRes.data.error) || userRes.error || 'Failed to restore account from the database.');
            setLoading(false);
            return { ok: false, error: (userRes.data && userRes.data.error) || userRes.error || 'Failed to restore account from the database.' };
        }

        const restoredUser = userRes.data.user;
        if (restoredUser.role === 'student') {
            setStudents([restoredUser]);
        } else {
            setFaculty([restoredUser]);
        }

        const workspaceResult = await refreshWorkspace(restoredUser, restoredUser.role, { blocking: true });
        if (workspaceResult.ok || workspaceResult.aborted) {
            setSignInHydrationFailed(false);
        }
        return workspaceResult;
    }, [refreshWorkspace, setFaculty, setStudents, signOut]);

    useEffect(function () {
        if (!loading && !loadError && session && !user) {
            signOut();
        }
    }, [loading, loadError, session, user, signOut]);

    useEffect(function () {
        reload();
        return function () {
            if (workspaceControllerRef.current) {
                workspaceControllerRef.current.abort();
            }
        };
    }, [reload]);

    const studentEnrolledSections = useMemo(function () {
        if (!user || user.role !== 'student') {
            return [];
        }
        return getEnrolledSections(user, courseSections);
    }, [user, courseSections]);

    const allowedFacultyIds = useMemo(function () {
        return getAllowedFacultyIds(studentEnrolledSections);
    }, [studentEnrolledSections]);

    const findClassConflict = useCallback(function (slot) {
        return findClassScheduleConflict(slot, studentEnrolledSections);
    }, [studentEnrolledSections]);

    return useMemo(function () {
        return Object.assign(
            {
                loading: loading,
                loadError: loadError,
                signInHydrationFailed: signInHydrationFailed,
                reload: reload,
                refreshWorkspace: refreshWorkspace,
                now: now,
                today: today,
                feedback: feedback,
                setFeedback: setFeedback,
                slots: slots,
                appointments: appointments,
                courseSections: courseSections,
                studentEnrolledSections: studentEnrolledSections,
                allowedFacultyIds: allowedFacultyIds,
                findClassConflict: findClassConflict,
                getFaculty: getFaculty,
                syncFacultyAvailability: syncFacultyAvailability,
                syncCheckedSlot: syncCheckedSlot,
                getStudent: getStudent,
                selection: selection,
                setSelection: setSelection,
            },
            accounts,
            appointmentActions,
            availability
        );
    }, [
        loading,
        loadError,
        signInHydrationFailed,
        reload,
        refreshWorkspace,
        now,
        today,
        feedback,
        slots,
        appointments,
        courseSections,
        studentEnrolledSections,
        allowedFacultyIds,
        findClassConflict,
        getFaculty,
        syncFacultyAvailability,
        syncCheckedSlot,
        getStudent,
        selection,
        accounts,
        appointmentActions,
        availability,
    ]);
}
