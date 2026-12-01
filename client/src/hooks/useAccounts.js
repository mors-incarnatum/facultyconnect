import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    getJson,
    postJson,
    setApiAuthLocked,
    setApiCsrfToken,
    setApiSessionIdentity,
    setSessionExpiredHandler,
} from '../utils/api.js';

function failure(res, fallback) {
    return {
        ok: false,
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
    const [logoutPending, setLogoutPending] = useState(false);
    const [logoutError, setLogoutError] = useState('');
    const checkControllerRef = useRef(null);
    const checkSeqRef = useRef(0);
    const sessionRequestRef = useRef(0);
    const onSignOutRef = useRef(onSignOut);
    onSignOutRef.current = onSignOut;

    const clearIdentity = useCallback(function () {
        sessionRequestRef.current += 1;
        setSession(null);
        setApiSessionIdentity(null);
        setApiCsrfToken('');
        setSelection({ facultyId: null, slotId: null });
        setFaculty([]);
        setStudents([]);
        if (onSignOutRef.current) onSignOutRef.current();
    }, [setSelection]);

    const expireSession = useCallback(function () {
        setApiAuthLocked(false);
        setLogoutPending(false);
        setLogoutError('');
        clearIdentity();
    }, [clearIdentity]);

    useEffect(function () {
        setSessionExpiredHandler(expireSession);
        return function () {
            setSessionExpiredHandler(null);
            if (checkControllerRef.current) checkControllerRef.current.abort();
        };
    }, [expireSession]);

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
        setLogoutError('');
        setLogoutPending(false);
        setApiAuthLocked(false);
        if (!res.data.authenticated || !res.data.user) {
            clearIdentity();
            return { ok: true, authenticated: false };
        }
        const actor = res.data.user;
        const nextSession = {
            id: actor.id,
            role: actor.role,
            actor: actor,
            csrfToken: res.data.csrfToken || '',
        };
        setApiSessionIdentity({ id: actor.id, role: actor.role });
        setApiCsrfToken(nextSession.csrfToken);
        setSession(nextSession);
        if (actor.role === 'student') {
            setStudents([actor]);
        } else if (actor.role === 'faculty') {
            setFaculty([actor]);
        }
        return { ok: true, authenticated: true, user: actor, role: actor.role };
    }, [clearIdentity]);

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
            const actor = res.data.user;
            setSession({ id: actor.id, role: actor.role, actor: actor, csrfToken: res.data.csrfToken || '' });
            setApiSessionIdentity({ id: actor.id, role: actor.role });
            setApiCsrfToken(res.data.csrfToken || '');
            if (actor.role === 'student') setStudents([actor]);
            if (actor.role === 'faculty') setFaculty([actor]);
            setReady(true);
        });
        return function () { mounted = false; };
    }, [clearIdentity]);

    const user = session ? session.actor : null;

    const checkEmail = useCallback(async function (email) {
        const trimmed = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (checkControllerRef.current) checkControllerRef.current.abort();
        if (!trimmed) return { valid: false };
        const controller = new AbortController();
        checkControllerRef.current = controller;
        const seq = ++checkSeqRef.current;
        const queryString = new URLSearchParams({ email: trimmed }).toString();
        const res = await getJson(`/getCheckEmail?${queryString}`, { signal: controller.signal });
        if (res.aborted || seq !== checkSeqRef.current) return { valid: false, aborted: true };
        if (!res.ok) return { valid: false, error: res.error || 'Unable to check the email address.' };
        return { valid: Boolean(res.data && res.data.ok && res.data.valid) };
    }, []);

    const signIn = useCallback(async function (email, password) {
        // Invalidate responses tied to the previous identity before starting a new login.
        clearIdentity();
        setApiAuthLocked(false);
        const login = await postJson('/login', { email: email, password: password });
        if (!login.ok || !login.data || !login.data.ok) {
            if (login.status === 401) {
                return { ok: false, error: 'Email or password is incorrect.', fieldErrors: {}, status: 401 };
            }
            return failure(login, 'Unable to sign in. Check your details and try again.');
        }
        const restored = await restoreSession();
        if (!restored.ok || !restored.authenticated) {
            return { ok: false, error: restored.error || 'Your sign-in could not be verified. Please retry.' };
        }
        if (typeof onSignIn === 'function') {
            const hydration = await onSignIn(restored.user, restored.role);
            if (!hydration || hydration.ok === false) {
                return {
                    ok: false,
                    hydrationFailed: true,
                    role: restored.role,
                    error: (hydration && hydration.error) || 'Signed in, but your workspace could not be loaded. Please retry.',
                };
            }
        }
        return { ok: true, role: restored.role, user: restored.user };
    }, [clearIdentity, onSignIn, restoreSession]);

    const signOut = useCallback(async function () {
        if (logoutPending) return { ok: false, error: 'Sign out is already being confirmed.' };
        setLogoutPending(true);
        setLogoutError('');
        setApiAuthLocked(true);
        const res = await postJson('/logout', {});
        if (res.ok && res.data && res.data.ok) {
            setApiAuthLocked(false);
            clearIdentity();
            setLogoutPending(false);
            return { ok: true };
        }
        if (res.status === 401) {
            expireSession();
            return { ok: true, expired: true };
        }
        const message = (res.data && res.data.error) || res.error || 'Unable to confirm sign out. Retry before continuing.';
        setApiAuthLocked(true);
        setLogoutPending(false);
        setLogoutError(message);
        return { ok: false, error: message };
    }, [logoutPending, clearIdentity, expireSession]);

    const register = useCallback(async function ({ role, name, email, department, password, confirmPassword }) {
        const res = await postJson('/register', {
            role: role,
            name: name,
            email: email,
            department: department,
            password: password,
            confirmPassword: confirmPassword,
        });
        if (!res.ok || !res.data || !res.data.ok) return failure(res, 'Unable to create account.');
        return { ok: true, user: res.data.user };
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
            logoutPending,
            logoutError,
            signIn,
            signOut,
            register,
            checkEmail,
            restoreSession,
        };
    }, [faculty, students, user, session, ready, sessionError, logoutPending, logoutError, signIn, signOut, register, checkEmail, restoreSession]);
}
