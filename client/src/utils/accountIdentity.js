import { useCallback, useEffect, useRef, useState } from 'react';
import { setSessionExpiredHandler } from './api.js';

export function isAllowedReturnPath(path, role) {
    if (typeof path !== 'string' || !path.startsWith(`/${role}`)) {
        return false;
    }
    return ['', '/', '?'].includes(path.charAt(role.length + 1));
}

export function useAccountIdentity(setSelection, onSignOut) {
    const [faculty, setFaculty] = useState([]);
    const [students, setStudents] = useState([]);
    const [session, setSession] = useState(null);
    const sessionRequestRef = useRef(0);
    const onSignOutRef = useRef(onSignOut);
    onSignOutRef.current = onSignOut;

    const clearIdentity = useCallback(function () {
        sessionRequestRef.current += 1;
        setSession(null);
        setSelection({ facultyId: null, slotId: null });
        setFaculty([]);
        setStudents([]);
        if (onSignOutRef.current) {
            onSignOutRef.current();
        }
    }, [setSelection]);

    useEffect(function () {
        setSessionExpiredHandler(clearIdentity);
        return function () {
            setSessionExpiredHandler(null);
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

    const updateActor = useCallback(function (updatedUser) {
        if (!updatedUser || !updatedUser.id) {
            return;
        }
        const safeActor = {
            id: updatedUser.id,
            role: updatedUser.role,
            name: updatedUser.name,
            email: updatedUser.email,
            pronouns: updatedUser.pronouns || '',
            avatar: updatedUser.avatar || '',
        };
        setSession(function (current) {
            if (!current || current.id !== updatedUser.id) {
                return current;
            }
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

    return {
        faculty,
        students,
        session,
        setFaculty,
        setStudents,
        sessionRequestRef,
        clearIdentity,
        applyAuthenticatedActor,
        updateActor,
    };
}

