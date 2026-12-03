import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getJson } from '../utils/api.js';
import { ACTIVE, applyAutoDecline, shouldAutoDecline } from '../utils/presentation.js';
import { findClassScheduleConflict, getAllowedFacultyIds, getEnrolledSections } from '../utils/enrollment.js';
import { localDate } from '../utils/clock.js';
import { useAccounts } from './useAccounts.js';
import { useAppointmentActions } from './useAppointmentActions.js';
import { useClock } from './useClock.js';
import { useFacultyAvailability } from './useFacultyAvailability.js';

const FOCUS_REFRESH_THROTTLE_MS = 15000;

function occupiedSlotIds(occupiedSlots) {
    return new Set((Array.isArray(occupiedSlots) ? occupiedSlots : []).map(function (entry) {
        return typeof entry === 'string' ? entry : entry && entry.slotId;
    }).filter(Boolean));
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
    const reloadRef = useRef(null);
    const workspaceControllerRef = useRef(null);
    const workspaceRefreshRef = useRef(null);
    const workspaceHydratedRef = useRef(null);
    const workspaceDataVersionRef = useRef(0);
    const refreshWorkspaceRef = useRef(null);
    const setFacultyRef = useRef(null);
    const setStudentsRef = useRef(null);
    const handleSignInProxy = useCallback(async function (signedInUser, role) {
        if (signInRef.current) {
            return signInRef.current(signedInUser, role);
        }
    }, []);
    const handleSignOut = useCallback(function () {
        setSignInHydrationFailed(false);
        setLoadError('');
        setLoading(false);
        workspaceHydratedRef.current = null;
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

    const accounts = useAccounts({
        setSelection: setSelection,
        onSignIn: handleSignInProxy,
        onSignOut: handleSignOut,
    });
    const faculty = accounts.faculty;
    const students = accounts.students;
    const setFaculty = accounts.setFaculty;
    const setStudents = accounts.setStudents;
    const session = accounts.session;
    const accountsReady = accounts.ready;
    const user = useMemo(function () {
        const actor = accounts.user;
        if (!actor || !session) return null;
        const workspaceProfile = session.role === 'student'
            ? students.find(person => person.id === session.id)
            : faculty.find(person => person.id === session.id);
        // Workspace fields enrich the profile while the authenticated actor stays authoritative.
        return Object.assign({}, workspaceProfile || {}, actor, { id: session.id, role: session.role });
    }, [accounts.user, session, students, faculty]);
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

    const markWorkspaceDataChanged = useCallback(function () {
        workspaceDataVersionRef.current += 1;
        workspaceHydratedRef.current = null;
    }, []);

    const syncFacultyAvailability = useCallback(function (facultyId, data) {
        if (!data || !Array.isArray(data.slots)) {
            return;
        }
        markWorkspaceDataChanged();
        if (data.faculty && data.faculty.id === facultyId) {
            setFaculty(list => list.filter(person => person.id !== facultyId).concat(data.faculty));
        }
        const occupiedIds = occupiedSlotIds(data.occupiedSlots);
        setSlots(function (list) {
            return list.filter(function (slot) {
                return slot.facultyId !== facultyId;
            }).concat(data.slots.map(function (slot) {
                return Object.assign({}, slot, {
                    facultyId: slot.facultyId || facultyId,
                    occupied: occupiedIds.has(slot.id),
                });
            }));
        });
    }, [setFaculty, markWorkspaceDataChanged]);

    const syncCheckedSlot = useCallback(function (slot, holder) {
        if (!slot) return;
        markWorkspaceDataChanged();
        setSlots(function (list) {
            const previous = list.find(item => item.id === slot.id);
            const nextSlot = Object.assign({}, previous || {}, slot, {
                facultyId: slot.facultyId || (previous && previous.facultyId),
                occupied: Boolean(holder && (holder.occupied || holder.slotId === slot.id)),
            });
            return list.filter(function (item) { return item.id !== slot.id; }).concat(nextSlot);
        });
    }, [markWorkspaceDataChanged]);

    const appointmentActions = useAppointmentActions({
        user: user,
        appointments: appointments,
        setAppointments: setAppointments,
        slots: slots,
        now: now,
        syncFacultyAvailability: syncFacultyAvailability,
        syncCheckedSlot: syncCheckedSlot,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
    });

    const availability = useFacultyAvailability({
        schedules: schedules,
        setSchedules: setSchedules,
        user: user,
        session: session,
        setSlots: setSlots,
        setAppointments: setAppointments,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
    });
    clearDraftRef.current = availability.setScheduleDraft;

    const sessionRef = useRef(session);
    sessionRef.current = session;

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
            const occupiedIds = occupiedSlotIds(data.occupiedSlots);
            setSlots(data.slots.map(function (slot) {
                return Object.assign({}, slot, { occupied: occupiedIds.has(slot.id) });
            }));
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
            const occupiedIds = occupiedSlotIds(data.occupiedSlots);
            setSlots(data.slots.map(function (slot) {
                return Object.assign({}, slot, { occupied: occupiedIds.has(slot.id) || Boolean(slot.occupied) });
            }));
        }
        if (Array.isArray(data.appointments)) {
            setAppointments(data.appointments);
        }
        if (data.faculty && data.faculty.id && data.schedule) {
            setSchedules(function (current) {
                return Object.assign({}, current, { [data.faculty.id]: data.schedule });
            });
        }
        if (Array.isArray(data.courseSections)) {
            setCourseSections(data.courseSections);
        }
    }, [setFaculty, setStudents]);

    const refreshWorkspace = useCallback(async function (overrideUser, overrideRole, options) {
        const blocking = Boolean(options && options.blocking);
        const force = Boolean(options && options.force);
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
        if (!blocking && !force && workspaceHydratedRef.current && workspaceHydratedRef.current.key === refreshKey
            && Date.now() - workspaceHydratedRef.current.at < 750) {
            return { ok: true, deduped: true };
        }
        if (workspaceRefreshRef.current && workspaceRefreshRef.current.key === refreshKey) {
            if (!blocking) return workspaceRefreshRef.current.promise;
            // A blocking refresh must own its loading/error lifecycle rather than
            // joining a non-blocking request that cannot finish that lifecycle.
            if (workspaceControllerRef.current) workspaceControllerRef.current.abort();
            workspaceRefreshRef.current = null;
        }
        if (workspaceControllerRef.current) {
            workspaceControllerRef.current.abort();
            if (!blocking) setLoading(false);
        }
        const controller = new AbortController();
        workspaceControllerRef.current = controller;
        const startingDataVersion = workspaceDataVersionRef.current;

        const endpoint = targetRole === 'student' ? '/student/workspace' : '/faculty/workspace';

        const request = getJson(endpoint, { signal: controller.signal });
        const refreshPromise = request.then(async function (res) {
        if (res.aborted) {
            return { ok: false, aborted: true };
        }

        const latestSession = sessionRef.current;
        if (!latestSession || latestSession.id !== targetId || latestSession.role !== targetRole) {
            return { ok: false, aborted: true };
        }
        if (controller.signal.aborted || workspaceControllerRef.current !== controller) {
            return { ok: false, aborted: true };
        }

        if (!res.ok || !res.data || !res.data.ok) {
            const errMsg = (res.data && res.data.error) || res.error || 'Failed to load workspace data from the database.';
            if (res.status === 401) {
                if (blocking) setLoading(false);
                return { ok: false, expired: true, error: errMsg };
            }
            if (blocking) {
                setLoadError(errMsg);
                setLoading(false);
            }
            return { ok: false, error: errMsg };
        }

        if (startingDataVersion !== workspaceDataVersionRef.current) {
            if (blocking) setLoading(false);
            setTimeout(function () {
                const activeSession = sessionRef.current;
                if (activeSession && activeSession.id === targetId && activeSession.role === targetRole
                    && !controller.signal.aborted && typeof refreshWorkspaceRef.current === 'function') {
                    refreshWorkspaceRef.current({ id: activeSession.id, role: activeSession.role }, activeSession.role, { force: true });
                }
            }, 0);
            return { ok: false, stale: true };
        }

        if (targetRole === 'student') {
            applyStudentWorkspace(res.data);
        } else {
            applyFacultyWorkspace(res.data);
        }

        workspaceHydratedRef.current = { key: refreshKey, at: Date.now() };
        if (blocking) {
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
    }, [applyStudentWorkspace, applyFacultyWorkspace]);
    refreshWorkspaceRef.current = refreshWorkspace;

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
        setLoading(true);
        setLoadError('');
        let currentSession = accounts.session;
        if (accounts.sessionError) {
            const restored = await accounts.restoreSession();
            if (!restored.ok) {
                setLoadError(restored.error || accounts.sessionError || 'Unable to verify your sign-in.');
                setLoading(false);
                return { ok: false, error: restored.error };
            }
            currentSession = restored.authenticated ? {
                id: restored.user.id, role: restored.role, actor: restored.user,
            } : null;
        }
        if (!currentSession || !currentSession.id) {
            setLoadError('');
            setLoading(false);
            return { ok: true, authenticated: false };
        }
        const workspaceResult = await refreshWorkspace(currentSession.actor, currentSession.role, { blocking: true });
        if (workspaceResult.ok || workspaceResult.aborted) {
            setSignInHydrationFailed(false);
        }
        return workspaceResult;
    }, [refreshWorkspace, accounts.restoreSession, accounts.sessionError, accounts.session]);

    reloadRef.current = reload;
    useEffect(function () {
        if (accountsReady) {
            reloadRef.current();
        }
        return function () {
            if (workspaceControllerRef.current) {
                workspaceControllerRef.current.abort();
            }
        };
    }, [accountsReady]);

    useEffect(function () {
        function refreshWhenActive() {
            if (document.visibilityState === 'hidden') return;
            const currentSession = sessionRef.current;
            if (!currentSession || !currentSession.id || !currentSession.role) return;
            const refreshKey = `${currentSession.role}:${currentSession.id}`;
            const last = workspaceHydratedRef.current;
            if (last && last.key === refreshKey && Date.now() - last.at < FOCUS_REFRESH_THROTTLE_MS) return;
            if (typeof refreshWorkspaceRef.current === 'function') {
                refreshWorkspaceRef.current({ id: currentSession.id, role: currentSession.role }, currentSession.role, { force: true });
            }
        }
        window.addEventListener('focus', refreshWhenActive);
        document.addEventListener('visibilitychange', refreshWhenActive);
        return function () {
            window.removeEventListener('focus', refreshWhenActive);
            document.removeEventListener('visibilitychange', refreshWhenActive);
        };
    }, []);

    const studentEnrolledSections = useMemo(function () {
        if (!user || user.role !== 'student') {
            return [];
        }
        return getEnrolledSections(user, courseSections);
    }, [user, courseSections]);

    const allowedFacultyIds = useMemo(function () {
        return getAllowedFacultyIds(studentEnrolledSections);
    }, [studentEnrolledSections]);

    const bookableFacultyIds = useMemo(function () {
        const optedInFacultyIds = faculty
            .filter(function (record) { return record.offersGeneralConsultations === true; })
            .map(function (record) { return record.id; });
        return Array.from(new Set(allowedFacultyIds.concat(optedInFacultyIds)));
    }, [faculty, allowedFacultyIds]);

    const findClassConflict = useCallback(function (slot) {
        return findClassScheduleConflict(slot, studentEnrolledSections);
    }, [studentEnrolledSections]);

    const ownActiveSlots = useMemo(function () {
        if (!user || user.role !== 'student') return [];
        return appointments.filter(function (appointment) {
            return appointment.studentId === user.id && ACTIVE.includes(appointment.status);
        }).map(function (appointment) {
            const slot = slots.find(function (candidate) { return candidate.id === appointment.slotId; });
            return slot && !shouldAutoDecline(appointment, slot, now) ? slot : null;
        }).filter(Boolean);
    }, [appointments, user, slots, now]);

    const isRecommendedSlot = useCallback(function (slot) {
        if (!slot || !bookableFacultyIds.includes(slot.facultyId)
            || !appointmentActions.isAvailable(slot) || findClassConflict(slot)) return false;
        return !ownActiveSlots.some(function (existing) {
            return existing.id !== slot.id && existing.date === slot.date
                && existing.start < slot.end && slot.start < existing.end;
        });
    }, [bookableFacultyIds, appointmentActions.isAvailable, findClassConflict, ownActiveSlots]);

    const getRecommendedSlotsFor = useCallback(function (facultyId) {
        return slots.filter(function (slot) {
            return slot.facultyId === facultyId && isRecommendedSlot(slot);
        }).sort(function (a, b) {
            return (a.date + a.start).localeCompare(b.date + b.start);
        });
    }, [slots, isRecommendedSlot]);

    const updateProfile = useCallback(async function (payload) {
        const result = await accounts.updateProfile(payload);
        if (result.ok) {
            markWorkspaceDataChanged();
        }
        return result;
    }, [accounts.updateProfile, markWorkspaceDataChanged]);

    const updateAcademic = useCallback(async function (payload) {
        const result = await accounts.updateAcademic(payload);
        if (result.ok) {
            if (session?.role === 'faculty' && Array.isArray(result.courseSections)) {
                setCourseSections(result.courseSections);
            }
            markWorkspaceDataChanged();
            await refreshWorkspace(null, null, { force: true });
        }
        return result;
    }, [accounts.updateAcademic, markWorkspaceDataChanged, refreshWorkspace, session?.role]);

    const authContext = useMemo(function () {
        return {
            user: user,
            session: session,
            ready: accounts.ready,
            sessionError: accounts.sessionError,
            signIn: accounts.signIn,
            signOut: accounts.signOut,
            register: accounts.register,
            checkEmail: accounts.checkEmail,
            restoreSession: accounts.restoreSession,
            fetchProfile: accounts.fetchProfile,
            updateProfile: updateProfile,
            updateAcademic: updateAcademic,
            changePassword: accounts.changePassword,
        };
    }, [user, session, accounts.ready, accounts.sessionError, accounts.signIn,
        accounts.signOut, accounts.register, accounts.checkEmail, accounts.restoreSession,
        accounts.fetchProfile, updateProfile, updateAcademic, accounts.changePassword]);

    const facultyRecordsContext = useMemo(function () {
        return { faculty: faculty, setFaculty: setFaculty, getFaculty: getFaculty };
    }, [faculty, setFaculty, getFaculty]);

    const studentRecordsContext = useMemo(function () {
        return { students: students, setStudents: setStudents, getStudent: getStudent };
    }, [students, setStudents, getStudent]);

    const clockContext = useMemo(function () {
        return { now: now, today: today };
    }, [now, today]);

    const workspaceControlContext = useMemo(function () {
        return {
            loading: loading,
            loadError: loadError,
            signInHydrationFailed: signInHydrationFailed,
            reload: reload,
            refreshWorkspace: refreshWorkspace,
        };
    }, [loading, loadError, signInHydrationFailed, reload, refreshWorkspace]);

    const feedbackContext = useMemo(function () {
        return { feedback: feedback, setFeedback: setFeedback };
    }, [feedback]);

    const appointmentDataContext = useMemo(function () {
        return {
            slots: slots,
            appointments: appointments,
            getSlot: appointmentActions.getSlot,
            getAppointment: appointmentActions.getAppointment,
            holderOf: appointmentActions.holderOf,
        };
    }, [slots, appointments, appointmentActions.getSlot, appointmentActions.getAppointment, appointmentActions.holderOf]);

    const studentWorkspaceContext = useMemo(function () {
        return {
            courseSections: courseSections,
            studentEnrolledSections: studentEnrolledSections,
            allowedFacultyIds: allowedFacultyIds,
            bookableFacultyIds: bookableFacultyIds,
            findClassConflict: findClassConflict,
            syncFacultyAvailability: syncFacultyAvailability,
            syncCheckedSlot: syncCheckedSlot,
            selection: selection,
            setSelection: setSelection,
            isAvailable: appointmentActions.isAvailable,
            availableSlotsFor: appointmentActions.availableSlotsFor,
            recommendedSlotsFor: getRecommendedSlotsFor,
            isRecommendedSlot: isRecommendedSlot,
            createAppointment: appointmentActions.createAppointment,
            updateTopic: appointmentActions.updateTopic,
            deleteTopic: appointmentActions.deleteTopic,
            setStatus: appointmentActions.setStatus,
        };
    }, [courseSections, studentEnrolledSections, allowedFacultyIds, bookableFacultyIds, findClassConflict,
        syncFacultyAvailability, syncCheckedSlot, selection, appointmentActions.isAvailable,
        appointmentActions.availableSlotsFor, getRecommendedSlotsFor, isRecommendedSlot, appointmentActions.createAppointment,
        appointmentActions.updateTopic, appointmentActions.deleteTopic, appointmentActions.setStatus]);

    const facultyWorkspaceContext = useMemo(function () {
        return {
            courseSections: courseSections,
            schedules: availability.schedules,
            setSchedules: availability.setSchedules,
            scheduleDraft: availability.scheduleDraft,
            setScheduleDraft: availability.setScheduleDraft,
            facultySchedule: availability.facultySchedule,
            loadConsultationDetails: availability.loadConsultationDetails,
            refreshFacultyAvailability: availability.refreshFacultyAvailability,
            updateFacultyStatus: availability.updateFacultyStatus,
            saveFacultySlot: availability.saveFacultySlot,
            removeFacultySlot: availability.removeFacultySlot,
            saveFacultySchedule: availability.saveFacultySchedule,
        };
    }, [courseSections, availability.schedules, availability.setSchedules, availability.scheduleDraft,
        availability.setScheduleDraft, availability.facultySchedule, availability.loadConsultationDetails,
        availability.refreshFacultyAvailability, availability.updateFacultyStatus,
        availability.saveFacultySlot, availability.removeFacultySlot, availability.saveFacultySchedule]);

    return useMemo(function () {
        return {
            contexts: {
                auth: authContext,
                facultyRecords: facultyRecordsContext,
                studentRecords: studentRecordsContext,
                clock: clockContext,
                workspaceControl: workspaceControlContext,
                feedback: feedbackContext,
                appointmentData: appointmentDataContext,
                studentWorkspace: studentWorkspaceContext,
                facultyWorkspace: facultyWorkspaceContext,
            },
            loading: loading,
            loadError: loadError,
            signInHydrationFailed: signInHydrationFailed,
            reload: reload,
        };
    }, [
        loading,
        authContext,
        facultyRecordsContext,
        studentRecordsContext,
        clockContext,
        workspaceControlContext,
        feedbackContext,
        appointmentDataContext,
        studentWorkspaceContext,
        facultyWorkspaceContext,
        loadError,
        signInHydrationFailed,
        reload,
    ]);
}
