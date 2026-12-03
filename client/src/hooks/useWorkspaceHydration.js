import { useCallback, useEffect, useRef, useState } from 'react';
import { WorkspaceSyncCoordinator } from '../utils/workspaceSyncCoordinator.js';
import {
    FOCUS_REFRESH_THROTTLE_MS,
    buildSessionKey,
    executeReloadSequence,
    executeTrackedRefresh,
    hasActiveSession,
    resolveRefreshTarget,
} from '../utils/workspaceHydrationSequence.js';

function useWorkspaceAutoSync({
    accountsReady,
    sessionKey,
    coordinatorRef,
    sessionRef,
    reload,
    refreshWorkspace,
    resetWorkspaceSync,
}) {
    const hadSessionRef = useRef(false);

    useEffect(function () {
        if (sessionKey) {
            hadSessionRef.current = true;
            return;
        }
        if (hadSessionRef.current) {
            hadSessionRef.current = false;
            resetWorkspaceSync();
        }
    }, [sessionKey, resetWorkspaceSync]);

    useEffect(function () {
        if (accountsReady) {
            reload();
        }
        return function () {
            if (coordinatorRef.current) {
                coordinatorRef.current.abortAndReset();
            }
        };
    }, [accountsReady, reload, coordinatorRef]);

    useEffect(function () {
        function refreshWhenActive() {
            if (document.visibilityState === 'hidden') {
                return;
            }
            const currentSession = sessionRef.current;
            if (!hasActiveSession(currentSession)) {
                return;
            }
            const refreshKey = buildSessionKey(currentSession);
            if (coordinatorRef.current.isRecentlyHydrated(refreshKey, FOCUS_REFRESH_THROTTLE_MS)) {
                return;
            }
            refreshWorkspace({ id: currentSession.id, role: currentSession.role }, currentSession.role, { force: true });
        }
        window.addEventListener('focus', refreshWhenActive);
        document.addEventListener('visibilitychange', refreshWhenActive);
        return function () {
            window.removeEventListener('focus', refreshWhenActive);
            document.removeEventListener('visibilitychange', refreshWhenActive);
        };
    }, [refreshWorkspace, coordinatorRef, sessionRef]);
}

/**
 * Owns workspace hydration requests, loading/error state, focus/visibility sync, and reset lifecycle.
 */
export function useWorkspaceHydration({
    session,
    accountsReady,
    sessionError,
    restoreSession,
    applyWorkspaceData,
}) {
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [signInHydrationFailed, setSignInHydrationFailed] = useState(false);

    const coordinatorRef = useRef(null);
    if (!coordinatorRef.current) {
        coordinatorRef.current = new WorkspaceSyncCoordinator();
    }
    const sessionRef = useRef(session);
    sessionRef.current = session;
    const sessionErrorRef = useRef(sessionError);
    sessionErrorRef.current = sessionError;

    const markWorkspaceDataChanged = useCallback(function () {
        coordinatorRef.current.markDataChanged();
    }, []);

    const resetWorkspaceSync = useCallback(function () {
        setSignInHydrationFailed(false);
        setLoadError('');
        setLoading(false);
        coordinatorRef.current.abortAndReset();
    }, []);

    const refreshWorkspace = useCallback(async function runRefresh(overrideUser, overrideRole, options) {
        const blocking = Boolean(options && options.blocking);
        const force = Boolean(options && options.force);
        const target = resolveRefreshTarget(overrideUser, overrideRole, sessionRef.current);

        if (!target.id || !target.role) {
            if (blocking) {
                setLoading(false);
            }
            return { ok: true };
        }
        if (blocking) {
            setLoading(true);
            setLoadError('');
        }

        const refreshKey = `${target.role}:${target.id}`;
        const coordinator = coordinatorRef.current;
        const plan = coordinator.beginRefresh(refreshKey, { blocking: blocking, force: force });
        if (plan.action === 'dedupe') {
            return plan.result;
        }
        if (plan.action === 'join') {
            return plan.promise;
        }
        if (plan.preempted && !blocking) {
            setLoading(false);
        }

        return executeTrackedRefresh({
            target: target,
            refreshKey: refreshKey,
            coordinator: coordinator,
            plan: plan,
            blocking: blocking,
            sessionRef: sessionRef,
            applyWorkspaceData: applyWorkspaceData,
            setLoading: setLoading,
            setLoadError: setLoadError,
            runRefresh: runRefresh,
        });
    }, [applyWorkspaceData]);

    const handleSignIn = useCallback(async function (signedInUser, role) {
        // Keep the login page available if its first workspace load fails.
        setSignInHydrationFailed(true);
        const result = await refreshWorkspace(signedInUser, role, { blocking: true });
        if (result.ok || result.aborted) {
            setSignInHydrationFailed(false);
        }
        return result;
    }, [refreshWorkspace]);

    const reload = useCallback(function () {
        return executeReloadSequence({
            sessionRef: sessionRef,
            sessionErrorRef: sessionErrorRef,
            restoreSession: restoreSession,
            refreshWorkspace: refreshWorkspace,
            setLoading: setLoading,
            setLoadError: setLoadError,
            setSignInHydrationFailed: setSignInHydrationFailed,
        });
    }, [refreshWorkspace, restoreSession]);

    useWorkspaceAutoSync({
        accountsReady: accountsReady,
        sessionKey: buildSessionKey(session),
        coordinatorRef: coordinatorRef,
        sessionRef: sessionRef,
        reload: reload,
        refreshWorkspace: refreshWorkspace,
        resetWorkspaceSync: resetWorkspaceSync,
    });

    return {
        loading: loading,
        loadError: loadError,
        signInHydrationFailed: signInHydrationFailed,
        markWorkspaceDataChanged: markWorkspaceDataChanged,
        resetWorkspaceSync: resetWorkspaceSync,
        refreshWorkspace: refreshWorkspace,
        handleSignIn: handleSignIn,
        reload: reload,
    };
}
