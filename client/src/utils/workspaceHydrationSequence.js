import { getJson } from './api.js';

export const FOCUS_REFRESH_THROTTLE_MS = 15000;
const WORKSPACE_LOAD_FALLBACK_ERROR = 'Failed to load workspace data from the database.';

function pickTargetId(overrideUser, currentSession) {
    if (overrideUser && overrideUser.id) {
        return overrideUser.id;
    }
    if (currentSession && currentSession.id) {
        return currentSession.id;
    }
    return '';
}

function pickTargetRole(overrideRole, overrideUser, currentSession) {
    if (overrideRole) {
        return overrideRole;
    }
    if (overrideUser && overrideUser.role) {
        return overrideUser.role;
    }
    if (currentSession && currentSession.role) {
        return currentSession.role;
    }
    return '';
}

export function resolveRefreshTarget(overrideUser, overrideRole, currentSession) {
    return {
        id: pickTargetId(overrideUser, currentSession),
        role: pickTargetRole(overrideRole, overrideUser, currentSession),
    };
}

function resolveWorkspaceEndpoint(role) {
    if (role === 'student') {
        return '/student/workspace';
    }
    return '/faculty/workspace';
}

function isWorkspaceResponseValid(res) {
    if (!res || !res.ok) {
        return false;
    }
    const data = res.data;
    return Boolean(data && data.ok);
}

function extractWorkspaceError(res) {
    const data = res && res.data;
    if (data && data.error) {
        return data.error;
    }
    if (res && res.error) {
        return res.error;
    }
    return WORKSPACE_LOAD_FALLBACK_ERROR;
}

function sessionMatchesTarget(currentSession, targetId, targetRole) {
    if (!currentSession || currentSession.id !== targetId) {
        return false;
    }
    return currentSession.role === targetRole;
}

export function hasActiveSession(currentSession) {
    if (!currentSession || !currentSession.id) {
        return false;
    }
    return Boolean(currentSession.role);
}

export function buildSessionKey(currentSession) {
    if (!hasActiveSession(currentSession)) {
        return '';
    }
    return `${currentSession.role}:${currentSession.id}`;
}

function buildRestoredSession(restored) {
    if (!restored || !restored.authenticated) {
        return null;
    }
    if (!restored.user) {
        return null;
    }
    return {
        id: restored.user.id,
        role: restored.role,
        actor: restored.user,
    };
}

function handleFailedWorkspaceResponse({ res, blocking, setLoading, setLoadError }) {
    const errMsg = extractWorkspaceError(res);
    if (res && res.status === 401) {
        if (blocking) {
            setLoading(false);
        }
        return { ok: false, expired: true, error: errMsg };
    }
    if (blocking) {
        setLoadError(errMsg);
        setLoading(false);
    }
    return { ok: false, error: errMsg };
}

function scheduleStaleRetry({ sessionRef, controller, targetId, targetRole, runRefresh }) {
    setTimeout(function () {
        const activeSession = sessionRef.current;
        if (controller.signal.aborted) {
            return;
        }
        if (sessionMatchesTarget(activeSession, targetId, targetRole)) {
            runRefresh({ id: activeSession.id, role: activeSession.role }, activeSession.role, { force: true });
        }
    }, 0);
}

function isAbortCondition({ res, coordinator, controller, sessionRef, targetId, targetRole }) {
    if (res.aborted) {
        return true;
    }
    if (!sessionMatchesTarget(sessionRef.current, targetId, targetRole)) {
        return true;
    }
    return !coordinator.isControllerActive(controller);
}

async function resolveWorkspaceFetch(context) {
    if (isAbortCondition(context)) {
        return { ok: false, aborted: true };
    }
    if (!isWorkspaceResponseValid(context.res)) {
        return handleFailedWorkspaceResponse({
            res: context.res,
            blocking: context.blocking,
            setLoading: context.setLoading,
            setLoadError: context.setLoadError,
        });
    }
    if (!context.coordinator.isVersionCurrent(context.startingVersion)) {
        if (context.blocking) {
            context.setLoading(false);
        }
        scheduleStaleRetry({
            sessionRef: context.sessionRef,
            controller: context.controller,
            targetId: context.targetId,
            targetRole: context.targetRole,
            runRefresh: context.runRefresh,
        });
        return { ok: false, stale: true };
    }

    context.applyWorkspaceData(context.targetRole, context.res.data);
    context.coordinator.markHydrated(context.refreshKey);
    if (context.blocking) {
        context.setLoadError('');
        context.setLoading(false);
    }
    return { ok: true, data: context.res.data };
}

export function executeTrackedRefresh(context) {
    const request = getJson(resolveWorkspaceEndpoint(context.target.role), {
        signal: context.plan.controller.signal,
    });
    const refreshPromise = request.then(function (res) {
        return resolveWorkspaceFetch({
            res: res,
            coordinator: context.coordinator,
            controller: context.plan.controller,
            startingVersion: context.plan.startingVersion,
            targetId: context.target.id,
            targetRole: context.target.role,
            refreshKey: context.refreshKey,
            blocking: context.blocking,
            sessionRef: context.sessionRef,
            applyWorkspaceData: context.applyWorkspaceData,
            setLoading: context.setLoading,
            setLoadError: context.setLoadError,
            runRefresh: context.runRefresh,
        });
    });
    context.coordinator.registerInFlight(context.refreshKey, refreshPromise);
    refreshPromise.finally(function () {
        context.coordinator.finishInFlight(refreshPromise, context.plan.controller);
    });
    return refreshPromise;
}

export async function executeReloadSequence({
    sessionRef,
    sessionErrorRef,
    restoreSession,
    refreshWorkspace,
    setLoading,
    setLoadError,
    setSignInHydrationFailed,
}) {
    setLoading(true);
    setLoadError('');
    let currentSession = sessionRef.current;
    if (sessionErrorRef.current) {
        const restored = await restoreSession();
        if (!restored.ok) {
            setLoadError(restored.error || sessionErrorRef.current || 'Unable to verify your sign-in.');
            setLoading(false);
            return { ok: false, error: restored.error };
        }
        currentSession = buildRestoredSession(restored);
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
}

