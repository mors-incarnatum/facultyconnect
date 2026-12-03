import { useCallback, useMemo, useState } from 'react';
import { ACTIVE, applyAutoDecline, shouldAutoDecline } from '../utils/presentation.js';
import { findClassScheduleConflict, getAllowedFacultyIds, getEnrolledSections } from '../utils/enrollment.js';
import { localDate } from '../utils/clock.js';
import { useAccounts } from './useAccounts.js';
import { useAppointmentActions } from './useAppointmentActions.js';
import { useClock } from './useClock.js';
import { useFacultyAvailability } from './useFacultyAvailability.js';
import { useWorkspaceHydration } from './useWorkspaceHydration.js';

function occupiedSlotIds(occupiedSlots) {
    if (!Array.isArray(occupiedSlots)) {
        return new Set();
    }
    const ids = occupiedSlots.map(function (entry) {
        if (typeof entry === 'string') {
            return entry;
        }
        if (entry && entry.slotId) {
            return entry.slotId;
        }
        return '';
    }).filter(Boolean);
    return new Set(ids);
}

function normalizeWorkspaceSlots(rawSlots, occupiedSlots, preserveExisting) {
    const occupiedIds = occupiedSlotIds(occupiedSlots);
    return rawSlots.map(function (slot) {
        let isOccupied = occupiedIds.has(slot.id);
        if (preserveExisting && slot.occupied) {
            isOccupied = true;
        }
        return Object.assign({}, slot, { occupied: isOccupied });
    });
}

function buildEnrichedUser(actor, session, students, faculty) {
    if (!actor || !session) {
        return null;
    }
    let directory = faculty;
    if (session.role === 'student') {
        directory = students;
    }
    const workspaceProfile = directory.find(function (person) {
        return person.id === session.id;
    });
    // Workspace fields enrich the profile while the authenticated actor stays authoritative.
    return Object.assign({}, workspaceProfile || {}, actor, {
        id: session.id,
        role: session.role,
    });
}

function mergeFacultyProfile(list, facultyId, facultyRecord) {
    return list.filter(function (person) {
        return person.id !== facultyId;
    }).concat(facultyRecord);
}

function mergeFacultySlotsSnapshot(list, facultyId, data) {
    const occupiedIds = occupiedSlotIds(data.occupiedSlots);
    const remaining = list.filter(function (slot) {
        return slot.facultyId !== facultyId;
    });
    const updated = data.slots.map(function (slot) {
        return Object.assign({}, slot, {
            facultyId: slot.facultyId || facultyId,
            occupied: occupiedIds.has(slot.id),
        });
    });
    return remaining.concat(updated);
}

function mergeSingleCheckedSlot(list, slot, holder) {
    const previous = list.find(function (item) {
        return item.id === slot.id;
    });
    let previousFacultyId = '';
    if (previous && previous.facultyId) {
        previousFacultyId = previous.facultyId;
    }
    const isOccupied = Boolean(holder && (holder.occupied || holder.slotId === slot.id));
    const nextSlot = Object.assign({}, previous || {}, slot, {
        facultyId: slot.facultyId || previousFacultyId,
        occupied: isOccupied,
    });
    return list.filter(function (item) {
        return item.id !== slot.id;
    }).concat(nextSlot);
}

function applyStudentWorkspace(data, setters) {
    if (!data) {
        return;
    }
    if (data.student) {
        setters.setStudents([data.student]);
    }
    if (Array.isArray(data.faculty)) {
        setters.setFaculty(data.faculty);
    }
    if (Array.isArray(data.slots)) {
        setters.setSlots(normalizeWorkspaceSlots(data.slots, data.occupiedSlots, false));
    }
    if (Array.isArray(data.appointments)) {
        setters.setAppointments(data.appointments);
    }
    if (Array.isArray(data.courseSections)) {
        setters.setCourseSections(data.courseSections);
    }
}

function applyFacultyScheduleDoc(data, setSchedules) {
    const facultyId = data.faculty && data.faculty.id;
    if (!facultyId || !data.schedule) {
        return;
    }
    setSchedules(function (current) {
        return Object.assign({}, current, { [facultyId]: data.schedule });
    });
}

function applyFacultyWorkspace(data, setters) {
    if (!data) {
        return;
    }
    if (data.faculty) {
        setters.setFaculty([data.faculty]);
    }
    if (Array.isArray(data.students)) {
        setters.setStudents(data.students);
    }
    if (Array.isArray(data.slots)) {
        setters.setSlots(normalizeWorkspaceSlots(data.slots, data.occupiedSlots, true));
    }
    if (Array.isArray(data.appointments)) {
        setters.setAppointments(data.appointments);
    }
    applyFacultyScheduleDoc(data, setters.setSchedules);
    if (Array.isArray(data.courseSections)) {
        setters.setCourseSections(data.courseSections);
    }
}

function computeBookableFacultyIds(faculty, allowedFacultyIds) {
    const optedInFacultyIds = faculty
        .filter(function (record) {
            return record.offersGeneralConsultations === true;
        })
        .map(function (record) {
            return record.id;
        });
    return Array.from(new Set(allowedFacultyIds.concat(optedInFacultyIds)));
}

function computeOwnActiveSlots(user, appointments, slots, now) {
    if (!user || user.role !== 'student') {
        return [];
    }
    return appointments.filter(function (appointment) {
        return appointment.studentId === user.id && ACTIVE.includes(appointment.status);
    }).map(function (appointment) {
        const slot = slots.find(function (candidate) {
            return candidate.id === appointment.slotId;
        });
        if (slot && !shouldAutoDecline(appointment, slot, now)) {
            return slot;
        }
        return null;
    }).filter(Boolean);
}

function hasOwnActiveOverlap(ownActiveSlots, slot) {
    return ownActiveSlots.some(function (existing) {
        if (existing.id === slot.id || existing.date !== slot.date) {
            return false;
        }
        return existing.start < slot.end && slot.start < existing.end;
    });
}

function computeRecommendedSlots(slots, facultyId, isRecommendedSlot) {
    return slots.filter(function (slot) {
        return slot.facultyId === facultyId && isRecommendedSlot(slot);
    }).sort(function (a, b) {
        return (a.date + a.start).localeCompare(b.date + b.start);
    });
}

function shouldApplyFacultyCourseSections(session, result) {
    if (!session || session.role !== 'faculty') {
        return false;
    }
    return Array.isArray(result && result.courseSections);
}

function buildSignInHydrationError(hydrated, role) {
    let errorMessage = 'Signed in, but your workspace could not be loaded. Please retry.';
    if (hydrated && hydrated.error) {
        errorMessage = hydrated.error;
    }
    return {
        ok: false,
        hydrationFailed: true,
        role: role,
        error: errorMessage,
    };
}

function useWorkspaceCollections() {
    const [slots, setSlots] = useState([]);
    const [rawAppointments, setAppointments] = useState([]);
    const [schedules, setSchedules] = useState({});
    const [courseSections, setCourseSections] = useState([]);
    const [selection, setSelection] = useState({ facultyId: null, slotId: null });
    const [feedback, setFeedback] = useState('');
    const [draftEpoch, setDraftEpoch] = useState(0);

    const clearWorkspaceCollections = useCallback(function () {
        setSlots([]);
        setAppointments([]);
        setSchedules({});
        setCourseSections([]);
        setDraftEpoch(function (epoch) {
            return epoch + 1;
        });
    }, []);

    return {
        slots: slots,
        setSlots: setSlots,
        rawAppointments: rawAppointments,
        setAppointments: setAppointments,
        schedules: schedules,
        setSchedules: setSchedules,
        courseSections: courseSections,
        setCourseSections: setCourseSections,
        selection: selection,
        setSelection: setSelection,
        feedback: feedback,
        setFeedback: setFeedback,
        draftEpoch: draftEpoch,
        clearWorkspaceCollections: clearWorkspaceCollections,
    };
}

function useWorkspaceSyncBridge({ collections, setFaculty, setStudents }) {
    const applyWorkspaceData = useCallback(function (role, data) {
        const setters = {
            setFaculty: setFaculty,
            setStudents: setStudents,
            setSlots: collections.setSlots,
            setAppointments: collections.setAppointments,
            setSchedules: collections.setSchedules,
            setCourseSections: collections.setCourseSections,
        };
        if (role === 'student') {
            applyStudentWorkspace(data, setters);
            return;
        }
        applyFacultyWorkspace(data, setters);
    }, [
        setFaculty,
        setStudents,
        collections.setSlots,
        collections.setAppointments,
        collections.setSchedules,
        collections.setCourseSections,
    ]);

    return { applyWorkspaceData: applyWorkspaceData };
}

function useWorkspaceSlotSync({ setFaculty, setSlots, markWorkspaceDataChanged }) {
    const syncFacultyAvailability = useCallback(function (facultyId, data) {
        if (!data || !Array.isArray(data.slots)) {
            return;
        }
        markWorkspaceDataChanged();
        if (data.faculty && data.faculty.id === facultyId) {
            setFaculty(function (list) {
                return mergeFacultyProfile(list, facultyId, data.faculty);
            });
        }
        setSlots(function (list) {
            return mergeFacultySlotsSnapshot(list, facultyId, data);
        });
    }, [setFaculty, setSlots, markWorkspaceDataChanged]);

    const syncCheckedSlot = useCallback(function (slot, holder) {
        if (!slot) {
            return;
        }
        markWorkspaceDataChanged();
        setSlots(function (list) {
            return mergeSingleCheckedSlot(list, slot, holder);
        });
    }, [setSlots, markWorkspaceDataChanged]);

    return {
        syncFacultyAvailability: syncFacultyAvailability,
        syncCheckedSlot: syncCheckedSlot,
    };
}

function useStudentRecommendations({
    user, faculty, slots, appointments, courseSections, now, isAvailable,
}) {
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
        return computeBookableFacultyIds(faculty, allowedFacultyIds);
    }, [faculty, allowedFacultyIds]);

    const findClassConflict = useCallback(function (slot) {
        return findClassScheduleConflict(slot, studentEnrolledSections);
    }, [studentEnrolledSections]);

    const ownActiveSlots = useMemo(function () {
        return computeOwnActiveSlots(user, appointments, slots, now);
    }, [appointments, user, slots, now]);

    const isRecommendedSlot = useCallback(function (slot) {
        if (!slot || !bookableFacultyIds.includes(slot.facultyId)) {
            return false;
        }
        if (!isAvailable(slot) || findClassConflict(slot)) {
            return false;
        }
        return !hasOwnActiveOverlap(ownActiveSlots, slot);
    }, [bookableFacultyIds, isAvailable, findClassConflict, ownActiveSlots]);

    const getRecommendedSlotsFor = useCallback(function (facultyId) {
        return computeRecommendedSlots(slots, facultyId, isRecommendedSlot);
    }, [slots, isRecommendedSlot]);

    return {
        studentEnrolledSections: studentEnrolledSections,
        allowedFacultyIds: allowedFacultyIds,
        bookableFacultyIds: bookableFacultyIds,
        findClassConflict: findClassConflict,
        isRecommendedSlot: isRecommendedSlot,
        getRecommendedSlotsFor: getRecommendedSlotsFor,
    };
}

function useAccountActions({ accounts, hydration, setCourseSections }) {
    const signIn = useCallback(async function (email, password) {
        hydration.resetWorkspaceSync();
        const result = await accounts.signIn(email, password);
        if (!result || !result.ok) {
            return result;
        }
        const hydrated = await hydration.handleSignIn(result.user, result.role);
        if (!hydrated || hydrated.ok === false) {
            return buildSignInHydrationError(hydrated, result.role);
        }
        return result;
    }, [accounts.signIn, hydration.resetWorkspaceSync, hydration.handleSignIn]);

    const signOut = useCallback(async function () {
        const result = await accounts.signOut();
        if (result && result.ok) {
            hydration.resetWorkspaceSync();
        }
        return result;
    }, [accounts.signOut, hydration.resetWorkspaceSync]);

    const updateProfile = useCallback(async function (payload) {
        const result = await accounts.updateProfile(payload);
        if (result.ok) {
            hydration.markWorkspaceDataChanged();
        }
        return result;
    }, [accounts.updateProfile, hydration.markWorkspaceDataChanged]);

    const updateAcademic = useCallback(async function (payload) {
        const result = await accounts.updateAcademic(payload);
        if (!result.ok) {
            return result;
        }
        if (shouldApplyFacultyCourseSections(accounts.session, result)) {
            setCourseSections(result.courseSections);
        }
        hydration.markWorkspaceDataChanged();
        await hydration.refreshWorkspace(null, null, { force: true });
        return result;
    }, [
        accounts.updateAcademic,
        accounts.session,
        setCourseSections,
        hydration.markWorkspaceDataChanged,
        hydration.refreshWorkspace,
    ]);

    return {
        signIn: signIn,
        signOut: signOut,
        updateProfile: updateProfile,
        updateAcademic: updateAcademic,
    };
}

function useAuthContext({ user, accounts, accountActions }) {
    return useMemo(function () {
        return {
            user: user,
            session: accounts.session,
            ready: accounts.ready,
            sessionError: accounts.sessionError,
            signIn: accountActions.signIn,
            signOut: accountActions.signOut,
            register: accounts.register,
            checkEmail: accounts.checkEmail,
            restoreSession: accounts.restoreSession,
            fetchProfile: accounts.fetchProfile,
            updateProfile: accountActions.updateProfile,
            updateAcademic: accountActions.updateAcademic,
            changePassword: accounts.changePassword,
        };
    }, [
        user,
        accounts.session,
        accounts.ready,
        accounts.sessionError,
        accountActions.signIn,
        accountActions.signOut,
        accounts.register,
        accounts.checkEmail,
        accounts.restoreSession,
        accounts.fetchProfile,
        accountActions.updateProfile,
        accountActions.updateAcademic,
        accounts.changePassword,
    ]);
}

function useDirectoryAndControlContexts({
    accounts,
    getFaculty,
    getStudent,
    now,
    today,
    hydration,
    feedback,
    setFeedback,
}) {
    const facultyRecords = useMemo(function () {
        return { faculty: accounts.faculty, setFaculty: accounts.setFaculty, getFaculty: getFaculty };
    }, [accounts.faculty, accounts.setFaculty, getFaculty]);

    const studentRecords = useMemo(function () {
        return { students: accounts.students, setStudents: accounts.setStudents, getStudent: getStudent };
    }, [accounts.students, accounts.setStudents, getStudent]);

    const clock = useMemo(function () {
        return { now: now, today: today };
    }, [now, today]);

    const workspaceControl = useMemo(function () {
        return {
            loading: hydration.loading,
            loadError: hydration.loadError,
            signInHydrationFailed: hydration.signInHydrationFailed,
            reload: hydration.reload,
            refreshWorkspace: hydration.refreshWorkspace,
        };
    }, [
        hydration.loading,
        hydration.loadError,
        hydration.signInHydrationFailed,
        hydration.reload,
        hydration.refreshWorkspace,
    ]);

    const feedbackContext = useMemo(function () {
        return { feedback: feedback, setFeedback: setFeedback };
    }, [feedback, setFeedback]);

    return {
        facultyRecords: facultyRecords,
        studentRecords: studentRecords,
        clock: clock,
        workspaceControl: workspaceControl,
        feedback: feedbackContext,
    };
}

function useStudentWorkspaceContext({
    collections,
    appointmentActions,
    recommendations,
    slotSync,
}) {
    return useMemo(function () {
        return {
            courseSections: collections.courseSections,
            studentEnrolledSections: recommendations.studentEnrolledSections,
            allowedFacultyIds: recommendations.allowedFacultyIds,
            bookableFacultyIds: recommendations.bookableFacultyIds,
            findClassConflict: recommendations.findClassConflict,
            syncFacultyAvailability: slotSync.syncFacultyAvailability,
            syncCheckedSlot: slotSync.syncCheckedSlot,
            selection: collections.selection,
            setSelection: collections.setSelection,
            isAvailable: appointmentActions.isAvailable,
            availableSlotsFor: appointmentActions.availableSlotsFor,
            recommendedSlotsFor: recommendations.getRecommendedSlotsFor,
            isRecommendedSlot: recommendations.isRecommendedSlot,
            createAppointment: appointmentActions.createAppointment,
            updateTopic: appointmentActions.updateTopic,
            deleteTopic: appointmentActions.deleteTopic,
            cancelAppointment: appointmentActions.cancelAppointment,
        };
    }, [
        collections.courseSections,
        recommendations.studentEnrolledSections,
        recommendations.allowedFacultyIds,
        recommendations.bookableFacultyIds,
        recommendations.findClassConflict,
        slotSync.syncFacultyAvailability,
        slotSync.syncCheckedSlot,
        collections.selection,
        collections.setSelection,
        appointmentActions.isAvailable,
        appointmentActions.availableSlotsFor,
        recommendations.getRecommendedSlotsFor,
        recommendations.isRecommendedSlot,
        appointmentActions.createAppointment,
        appointmentActions.updateTopic,
        appointmentActions.deleteTopic,
        appointmentActions.cancelAppointment,
    ]);
}

function useFacultyWorkspaceContext({ collections, availability }) {
    return useMemo(function () {
        return {
            courseSections: collections.courseSections,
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
    }, [
        collections.courseSections,
        availability.schedules,
        availability.setSchedules,
        availability.scheduleDraft,
        availability.setScheduleDraft,
        availability.facultySchedule,
        availability.loadConsultationDetails,
        availability.refreshFacultyAvailability,
        availability.updateFacultyStatus,
        availability.saveFacultySlot,
        availability.removeFacultySlot,
        availability.saveFacultySchedule,
    ]);
}

/**
 * Root application state hook coordinating accounts, workspace hydration, appointments, and availability.
 */
export function useAppState() {
    const now = useClock();
    const today = localDate(now);
    const collections = useWorkspaceCollections();

    const appointments = useMemo(function () {
        return applyAutoDecline(collections.rawAppointments, collections.slots, now);
    }, [collections.rawAppointments, collections.slots, now]);

    const accounts = useAccounts({
        setSelection: collections.setSelection,
        onSignOut: collections.clearWorkspaceCollections,
    });

    const user = useMemo(function () {
        return buildEnrichedUser(accounts.user, accounts.session, accounts.students, accounts.faculty);
    }, [accounts.user, accounts.session, accounts.students, accounts.faculty]);

    const getFaculty = useCallback(function (id) {
        return accounts.faculty.find(function (record) {
            return record.id === id;
        });
    }, [accounts.faculty]);

    const getStudent = useCallback(function (id) {
        return accounts.students.find(function (record) {
            return record.id === id;
        });
    }, [accounts.students]);

    const syncBridge = useWorkspaceSyncBridge({
        collections: collections,
        setFaculty: accounts.setFaculty,
        setStudents: accounts.setStudents,
    });

    const hydration = useWorkspaceHydration({
        session: accounts.session,
        accountsReady: accounts.ready,
        sessionError: accounts.sessionError,
        restoreSession: accounts.restoreSession,
        applyWorkspaceData: syncBridge.applyWorkspaceData,
    });

    const slotSync = useWorkspaceSlotSync({
        setFaculty: accounts.setFaculty,
        setSlots: collections.setSlots,
        markWorkspaceDataChanged: hydration.markWorkspaceDataChanged,
    });

    const appointmentActions = useAppointmentActions({
        user: user,
        appointments: appointments,
        setAppointments: collections.setAppointments,
        slots: collections.slots,
        now: now,
        syncFacultyAvailability: slotSync.syncFacultyAvailability,
        syncCheckedSlot: slotSync.syncCheckedSlot,
        markWorkspaceDataChanged: hydration.markWorkspaceDataChanged,
    });

    const availability = useFacultyAvailability({
        schedules: collections.schedules,
        setSchedules: collections.setSchedules,
        user: user,
        session: accounts.session,
        setSlots: collections.setSlots,
        setAppointments: collections.setAppointments,
        markWorkspaceDataChanged: hydration.markWorkspaceDataChanged,
        draftEpoch: collections.draftEpoch,
    });

    const recommendations = useStudentRecommendations({
        user: user,
        faculty: accounts.faculty,
        slots: collections.slots,
        appointments: appointments,
        courseSections: collections.courseSections,
        now: now,
        isAvailable: appointmentActions.isAvailable,
    });

    const accountActions = useAccountActions({
        accounts: accounts,
        hydration: hydration,
        setCourseSections: collections.setCourseSections,
    });

    const auth = useAuthContext({ user: user, accounts: accounts, accountActions: accountActions });
    const support = useDirectoryAndControlContexts({
        accounts: accounts,
        getFaculty: getFaculty,
        getStudent: getStudent,
        now: now,
        today: today,
        hydration: hydration,
        feedback: collections.feedback,
        setFeedback: collections.setFeedback,
    });
    const appointmentData = useMemo(function () {
        return {
            slots: collections.slots,
            appointments: appointments,
            getSlot: appointmentActions.getSlot,
            getAppointment: appointmentActions.getAppointment,
            holderOf: appointmentActions.holderOf,
        };
    }, [
        collections.slots,
        appointments,
        appointmentActions.getSlot,
        appointmentActions.getAppointment,
        appointmentActions.holderOf,
    ]);
    const studentWorkspace = useStudentWorkspaceContext({
        collections: collections,
        appointmentActions: appointmentActions,
        recommendations: recommendations,
        slotSync: slotSync,
    });
    const facultyWorkspace = useFacultyWorkspaceContext({
        collections: collections,
        availability: availability,
    });

    return useMemo(function () {
        return {
            contexts: {
                auth: auth,
                facultyRecords: support.facultyRecords,
                studentRecords: support.studentRecords,
                clock: support.clock,
                workspaceControl: support.workspaceControl,
                feedback: support.feedback,
                appointmentData: appointmentData,
                studentWorkspace: studentWorkspace,
                facultyWorkspace: facultyWorkspace,
            },
            loading: hydration.loading,
            loadError: hydration.loadError,
            signInHydrationFailed: hydration.signInHydrationFailed,
            reload: hydration.reload,
        };
    }, [
        auth,
        support,
        appointmentData,
        studentWorkspace,
        facultyWorkspace,
        hydration.loading,
        hydration.loadError,
        hydration.signInHydrationFailed,
        hydration.reload,
    ]);
}
