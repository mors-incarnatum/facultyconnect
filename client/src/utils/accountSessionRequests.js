import { useCallback } from 'react';
import { postJson } from './api.js';
import { accountFailure, isInvalidUserResponse } from './accountResponse.js';

export function useAccountSessionRequests({ clearIdentity, applyAuthenticatedActor, onSignIn, setReady, setSessionError }) {
    const signIn = useCallback(async function (email, password) {
        clearIdentity();
        const login = await postJson('/login', { email: email, password: password });
        if (isInvalidUserResponse(login)) {
            if (login.status === 401) {
                return { ok: false, error: 'Email or password is incorrect.', fieldErrors: {}, status: 401 };
            }
            return accountFailure(login, 'Unable to sign in. Check your details and try again.');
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
    }, [applyAuthenticatedActor, clearIdentity, onSignIn, setReady, setSessionError]);

function didLogoutSucceed(res) {
    if (!res.ok) {
        return false;
    }
    if (!res.data) {
        return false;
    }
    return Boolean(res.data.ok);
}

    const signOut = useCallback(async function () {
        const res = await postJson('/logout', {});
        const logoutSucceeded = didLogoutSucceed(res);
        const sessionAlreadyExpired = res.status === 401;
        if (logoutSucceeded || sessionAlreadyExpired) {
            clearIdentity();
            return { ok: true };
        }
        return {
            ok: false,
            error: (res.data && res.data.error) || res.error || 'Unable to sign out right now. Please try again.',
        };
    }, [clearIdentity]);

    return { signIn, signOut };
}
