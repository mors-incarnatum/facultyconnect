import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getJson, postJson } from '../utils/api.js';

function loadSession() {
    try {
        return JSON.parse(sessionStorage.getItem('fc-session')) || null;
    } catch (err) {
        return null;
    }
}

function saveSession(value) {
    try {
        if (value) {
            sessionStorage.setItem('fc-session', JSON.stringify(value));
        } else {
            sessionStorage.removeItem('fc-session');
        }
    } catch (err) {
        // Ignore storage errors in restricted/private browser contexts.
        console.warn('Session storage unavailable:', err);
    }
}

function upsertUser(setter, nextUser) {
    if (!nextUser || !nextUser.id) {
        return;
    }
    setter(function (list) {
        const exists = list.some(function (entry) {
            return entry.id === nextUser.id;
        });
        return exists ? list : list.concat([nextUser]);
    });
}

export function useAccounts({ setSelection, onSignIn, onSignOut, onFacultyRegistered }) {
    const [faculty, setFaculty] = useState([]);
    const [students, setStudents] = useState([]);
    const [session, setSession] = useState(loadSession);
    const checkControllerRef = useRef(null);
    const checkSeqRef = useRef(0);

    useEffect(function () {
        return function () {
            if (checkControllerRef.current) {
                checkControllerRef.current.abort();
            }
        };
    }, []);

    const user = useMemo(function () {
        if (!session) {
            return null;
        }
        const list = session.role === 'student' ? students : faculty;
        const found = list.find(function (entry) {
            return entry.id === session.id;
        });
        if (!found) {
            return null;
        }
        return Object.assign({}, found, { role: session.role });
    }, [session, students, faculty]);

    const checkEmail = useCallback(async function (email) {
        const trimmed = typeof email === 'string' ? email.trim() : '';
        if (checkControllerRef.current) {
            checkControllerRef.current.abort();
            checkControllerRef.current = null;
        }
        if (!trimmed) {
            return { exists: false };
        }

        const controller = new AbortController();
        checkControllerRef.current = controller;
        const seq = checkSeqRef.current + 1;
        checkSeqRef.current = seq;

        const queryString = new URLSearchParams({ email: trimmed }).toString();
        const res = await getJson(`/getCheckEmail?${queryString}`, { signal: controller.signal });

        if (res.aborted || seq !== checkSeqRef.current) {
            return { exists: false, aborted: true };
        }
        if (!res.ok) {
            return { exists: false, error: res.error || 'Unable to verify email availability.' };
        }
        return { exists: Boolean(res.data && res.data.email) };
    }, []);

    const signIn = useCallback(async function (email, password) {
        const res = await postJson('/login', { email: email, password: password });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'No account found for that email address.',
            };
        }

        const data = res.data;
        upsertUser(data.role === 'student' ? setStudents : setFaculty, data.user);

        const nextSession = { role: data.role, id: data.user.id };
        setSession(nextSession);
        saveSession(nextSession);
        if (typeof onSignIn === 'function') {
            const hydration = await onSignIn(data.user, data.role);
            if (!hydration || hydration.ok === false) {
                return { ok: false, hydrationFailed: true, role: data.role,
                    error: (hydration && hydration.error) || 'Signed in, but your workspace could not be loaded. Please retry.' };
            }
        }
        return { ok: true, role: data.role };
    }, [onSignIn]);

    const signOut = useCallback(function () {
        setSession(null);
        saveSession(null);
        setSelection({ facultyId: null, slotId: null });
        if (typeof onSignOut === 'function') {
            onSignOut();
        }
    }, [setSelection, onSignOut]);

    const register = useCallback(async function ({ role, name, email, department, password }) {
        const res = await postJson('/register', {
            role: role,
            name: name,
            email: email,
            department: department,
            password: password,
        });
        if (!res.ok || !res.data || !res.data.ok) {
            return {
                ok: false,
                error: (res.data && res.data.error) || res.error || 'Unable to create account.',
            };
        }

        const createdUser = res.data.user;
        upsertUser(createdUser && createdUser.role === 'student' ? setStudents : setFaculty, createdUser);
        if (createdUser && createdUser.role === 'faculty' && res.data.schedule && onFacultyRegistered) {
            onFacultyRegistered(createdUser.id, res.data.schedule);
        }
        setSession(null);
        saveSession(null);
        return { ok: true, user: createdUser };
    }, [onFacultyRegistered]);

    return useMemo(function () {
        return {
            faculty: faculty,
            students: students,
            setFaculty: setFaculty,
            setStudents: setStudents,
            user: user,
            session: session,
            signIn: signIn,
            signOut: signOut,
            register: register,
            checkEmail: checkEmail,
        };
    }, [faculty, students, user, session, signIn, signOut, register, checkEmail]);
}
