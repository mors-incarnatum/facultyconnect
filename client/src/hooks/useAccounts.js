import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getJson, postJson, setSessionExpiredHandler } from '../utils/api.js';

function failure(res, fallback) {
    return {
        ok: false,
        code: (res.data && res.data.code) || '',
        error: (res.data && res.data.error) || res.error || fallback,
        fieldErrors: (res.data && (res.data.fieldErrors || res.data.errors)) || {},
        status: res.status,
    };
}

export function useAccounts({ setSelection, onSignIn, onSignOut }) {
    const [faculty, setFaculty] = useState([]);
    const [students, setStudents] = useState([]);
    const [session, setSession] = useState(null);
    const [ready, setReady] = useState(false);
    const [sessionError, setSessionError] = useState('');
    const checkControllerRef = useRef(null);
    const checkSeqRef = useRef(0);
    const sessionRequestRef = useRef(0);
    const onSignOutRef = useRef(onSignOut);
    onSignOutRef.current = onSignOut;

    const clearIdentity = useCallback(function () {
        sessionRequestRef.current += 1;
        setSession(null);
        setSelection({ facultyId: null, slotId: null });
        setFaculty([]);
        setStudents([]);
        if (onSignOutRef.current) onSignOutRef.current();
    }, [setSelection]);

    useEffect(function () {
        setSessionExpiredHandler(clearIdentity);
        return function () {
            setSessionExpiredHandler(null);
            if (checkControllerRef.current) checkControllerRef.current.abort();
        };
    }, [clearIdentity]);

    const applyAuthenticatedActor = useCallback(function (actor) {
        const nextSession = { id: actor.id, role: actor.role, actor: actor };
        setSession(nextSession);
        if (actor.role === 'student') {
            setStudents([actor]);
            setFaculty([]);
        } else if (actor.role === 'faculty') {
            setFaculty([actor]);
            setStudents([]);
        }
        return nextSession;
    }, []);

    const restoreSession = useCallback(async function () {
        const requestId = ++sessionRequestRef.current;
        const res = await getJson('/session', { cache: 'no-store' });
        if (requestId !== sessionRequestRef.current) return { ok: false, aborted: true };
        if (!res.ok || !res.data || !res.data.ok) {
            setSessionError(res.error || 'Unable to verify your sign-in. Please retry.');
            setReady(true);
            return { ok: false, error: res.error || 'Unable to verify your sign-in.' };
        }
        setSessionError('');
        setReady(true);
        if (!res.data.authenticated || !res.data.user) {
            clearIdentity();
            return { ok: true, authenticated: false };
        }
        const actor = res.data.user;
        applyAuthenticatedActor(actor);
        return { ok: true, authenticated: true, user: actor, role: actor.role };
    }, [applyAuthenticatedActor, clearIdentity]);

    useEffect(function () {
        let mounted = true;
        const requestId = ++sessionRequestRef.current;
        getJson('/session', { cache: 'no-store' }).then(function (res) {
            if (!mounted || requestId !== sessionRequestRef.current) return;
            if (!res.ok || !res.data || !res.data.ok) {
                setSessionError(res.error || 'Unable to verify your sign-in. Please retry.');
                setReady(true);
                return;
            }
            setSessionError('');
            if (!res.data.authenticated || !res.data.user) {
                clearIdentity();
                setReady(true);
                return;
            }
            applyAuthenticatedActor(res.data.user);
            setReady(true);
        });
        return function () { mounted = false; };
    }, [applyAuthenticatedActor, clearIdentity]);

    const user = session ? session.actor : null;

    const checkEmail = useCallback(async function (email) {
        const trimmed = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (checkControllerRef.current) checkControllerRef.current.abort();
        if (!trimmed) return { available: null };
        const controller = new AbortController();
        checkControllerRef.current = controller;
        const seq = ++checkSeqRef.current;
        const queryString = new URLSearchParams({ email: trimmed }).toString();
        const res = await getJson(`/getCheckEmail?${queryString}`, { signal: controller.signal });
        if (res.aborted || seq !== checkSeqRef.current) return { available: null, aborted: true };
        if (!res.ok || !res.data || !res.data.ok) {
            return { available: null, error: res.error || 'Unable to check email availability.' };
        }
        return { available: Boolean(res.data.available), error: '' };
    }, []);

    const signIn = useCallback(async function (email, password) {
        clearIdentity();
        const login = await postJson('/login', { email: email, password: password });
        if (!login.ok || !login.data || !login.data.ok || !login.data.user) {
            if (login.status === 401) {
                return { ok: false, error: 'Email or password is incorrect.', fieldErrors: {}, status: 401 };
            }
            return failure(login, 'Unable to sign in. Check your details and try again.');
        }

        const actor = login.data.user;
        applyAuthenticatedActor(actor);
        setSessionError('');
        setReady(true);

        // Let the session state commit before workspace hydration reads sessionRef.
        await new Promise(function (resolve) { setTimeout(resolve, 0); });
        if (typeof onSignIn === 'function') {
            const hydration = await onSignIn(actor, actor.role);
            if (!hydration || hydration.ok === false) {
                return {
                    ok: false,
                    hydrationFailed: true,
                    role: actor.role,
                    error: (hydration && hydration.error) || 'Signed in, but your workspace could not be loaded. Please retry.',
                };
            }
        }
        return { ok: true, role: actor.role, user: actor };
    }, [applyAuthenticatedActor, clearIdentity, onSignIn]);

    const signOut = useCallback(async function () {
        const res = await postJson('/logout', {});
        if ((res.ok && res.data && res.data.ok) || res.status === 401) {
            clearIdentity();
            return { ok: true };
        }
        return {
            ok: false,
            error: (res.data && res.data.error) || res.error || 'Unable to sign out right now. Please try again.',
        };
    }, [clearIdentity]);

    const register = useCallback(async function (payload) {
        const res = await postJson('/register', payload);
        if (!res.ok || !res.data || !res.data.ok) return failure(res, 'Unable to create account.');
        return { ok: true, user: res.data.user };
    }, []);

    const updateActor = useCallback(function (updatedUser) {
        if (!updatedUser || !updatedUser.id) return;
        const safeActor = {
            id: updatedUser.id,
            role: updatedUser.role,
            name: updatedUser.name,
            email: updatedUser.email,
            pronouns: updatedUser.pronouns || '',
            avatar: updatedUser.avatar || '',
        };
        setSession(function (current) {
            if (!current || current.id !== updatedUser.id) return current;
            return Object.assign({}, current, { actor: Object.assign({}, current.actor, safeActor) });
        });
        if (updatedUser.role === 'student') {
            setStudents(function (list) {
                const rest = list.filter(function (item) { return item.id !== updatedUser.id; });
                return rest.concat(updatedUser);
            });
        } else if (updatedUser.role === 'faculty') {
            setFaculty(function (list) {
                const rest = list.filter(function (item) { return item.id !== updatedUser.id; });
                return rest.concat(updatedUser);
            });
        }
    }, []);

    const fetchProfile = useCallback(async function () {
        const res = await getJson('/account/profile', { cache: 'no-store' });
        if (!res.ok || !res.data || !res.data.ok || !res.data.user) {
            return failure(res, 'Unable to load profile details.');
        }
        updateActor(res.data.user);
        return {
            ok: true,
            user: res.data.user,
            courseSections: Array.isArray(res.data.courseSections) ? res.data.courseSections : [],
        };
    }, [updateActor]);

    const updateProfile = useCallback(async function (payload) {
        const res = await postJson('/account/profile', payload);
        if (!res.ok || !res.data || !res.data.ok || !res.data.user) {
            return failure(res, 'Unable to save profile details.');
        }
        updateActor(res.data.user);
        return { ok: true, user: res.data.user };
    }, [updateActor]);

    const updateAcademic = useCallback(async function (payload) {
        const res = await postJson('/account/academic', payload);
        if (!res.ok || !res.data || !res.data.ok || !res.data.user) {
            return failure(res, 'Unable to save academic details.');
        }
        updateActor(res.data.user);
        return {
            ok: true,
            user: res.data.user,
            courseSections: Array.isArray(res.data.courseSections) ? res.data.courseSections : [],
            matchedExistingCount: res.data.matchedExistingCount || 0,
            warnings: (res.data && res.data.warnings) || null,
        };
    }, [updateActor]);

    const changePassword = useCallback(async function (payload) {
        const res = await postJson('/account/password', payload);
        if (!res.ok || !res.data || !res.data.ok) {
            return failure(res, 'Unable to update password.');
        }
        return { ok: true };
    }, []);

    return useMemo(function () {
        return {
            faculty,
            students,
            setFaculty,
            setStudents,
            user,
            session,
            ready,
            sessionError,
            signIn,
            signOut,
            register,
            checkEmail,
            restoreSession,
            fetchProfile,
            updateProfile,
            updateAcademic,
            changePassword,
        };
    }, [faculty, students, user, session, ready, sessionError, signIn, signOut, register, checkEmail, restoreSession, fetchProfile, updateProfile, updateAcademic, changePassword]);
}
