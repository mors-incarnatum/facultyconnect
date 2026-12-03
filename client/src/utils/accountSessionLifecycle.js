import { useCallback, useEffect, useState } from 'react';
import { getJson } from './api.js';
import { isInvalidAccountResponse } from './accountResponse.js';

export function useAccountSessionLifecycle(clearIdentity, applyAuthenticatedActor, sessionRequestRef) {
    const [ready, setReady] = useState(false);
    const [sessionError, setSessionError] = useState('');

    const restoreSession = useCallback(async function () {
        const requestId = ++sessionRequestRef.current;
        const res = await getJson('/session', { cache: 'no-store' });
        if (requestId !== sessionRequestRef.current) {
            return { ok: false, aborted: true };
        }
        if (isInvalidAccountResponse(res)) {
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
            if (!mounted || requestId !== sessionRequestRef.current) {
                return;
            }
            if (isInvalidAccountResponse(res)) {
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

    return { ready, setReady, sessionError, setSessionError, restoreSession };
}

