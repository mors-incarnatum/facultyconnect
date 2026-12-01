import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuthState, useClockState, useFacultyWorkspace, useFeedback } from '../../hooks/useApp.js';
import { todayLabel } from '../../utils/presentation.js';
import WorkspaceTrail from './WorkspaceTrail.jsx';
import WorkspaceSidebar from './WorkspaceSidebar.jsx';
import ScheduleDraftGuard from '../ScheduleDraftGuard.jsx';
import ErrorPage from '../../views/ErrorPage.jsx';
import {
    isLeavingAvailability,
    useDraftGuardEffects,
    useRouteFocusAndScroll,
} from './useShellNavigation.js';

export default function Shell({ role }) {
    const { now } = useClockState();
    const { user, signOut } = useAuthState();
    const { scheduleDraft, setScheduleDraft, saveFacultySchedule } = useFacultyWorkspace();
    const { feedback, setFeedback } = useFeedback();
    const { pathname, search, state, key } = useLocation();
    const navigate = useNavigate();
    const [leaving, setLeaving] = useState(null);
    const [draftError, setDraftError] = useState('');
    const [open, setOpen] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const loggingOut = useRef(false);
    const bypassDraftGuard = useRef(false);
    const main = useRef(null);

    useEffect(function () {
        if (user) {
            loggingOut.current = false;
        }
    }, [user]);

    const handleBlockNavigation = useCallback(function (target) {
        setLeaving(target);
        setDraftError('');
    }, []);

    useRouteFocusAndScroll({ pathname, search, state, key, mainRef: main, setOpen, setFeedback });
    useDraftGuardEffects({
        pathname, search, scheduleDraft, navigate,
        bypassRef: bypassDraftGuard,
        onBlock: handleBlockNavigation,
    });

    const handleCloseSidebar = useCallback(function () { setOpen(false); }, []);
    const handleToggleSidebar = useCallback(function () {
        setOpen(function (current) { return !current; });
    }, []);

    function finishLeaving() {
        const target = leaving;
        setLeaving(null);
        bypassDraftGuard.current = true;
        if (target === 'logout') {
            completeSignOut();
        } else {
            navigate(target);
        }
    }

    async function completeSignOut() {
        if (signingOut) return;
        setSigningOut(true);
        loggingOut.current = true;
        try {
            const result = await signOut();
            if (result && result.ok) {
                navigate('/');
            } else {
                loggingOut.current = false;
            }
        } finally {
            setSigningOut(false);
        }
    }

    async function handleSaveDraft() {
        const result = await saveFacultySchedule(scheduleDraft);
        if (!result.ok) {
            setDraftError(result.error);
            return;
        }
        finishLeaving();
    }

    function handleDiscardDraft() {
        setScheduleDraft(null);
        finishLeaving();
    }

    function handleSignOut() {
        if (scheduleDraft) {
            handleBlockNavigation('logout');
            return;
        }
        completeSignOut();
    }

    function handleNavigation(event) {
        if (
            !scheduleDraft
            || event.defaultPrevented
            || (typeof event.button === 'number' && event.button !== 0)
            || event.ctrlKey
            || event.metaKey
            || event.shiftKey
            || event.altKey
        ) {
            return;
        }
        const target = event.target.closest('a')?.getAttribute('href')?.replace(/^#/, '');
        if (isLeavingAvailability(target)) {
            event.preventDefault();
            event.stopPropagation();
            handleBlockNavigation(target);
        }
    }

    if (!user && loggingOut.current) { return null; }
    if (!user) { return <Navigate to="/login" replace state={{ from: pathname + search, role }} />; }
    if (user.role !== role) {
        return <ErrorPage status={403} recoveryTo={`/${user.role}`} recoveryLabel="Open my workspace" />;
    }

    return (
        <div className={`shell workspace-v2 workspace-${role}`} onClickCapture={handleNavigation}>
            <a
                className="skip-link"
                href="#workspace-content"
                onClick={function (event) { event.preventDefault(); main.current?.focus(); }}
            >
                Skip to content
            </a>
            <WorkspaceSidebar
                role={role}
                user={user}
                pathname={pathname}
                open={open}
                onToggle={handleToggleSidebar}
                onClose={handleCloseSidebar}
                onSignOut={handleSignOut}
                logoutPending={signingOut}
            />
            <main className="main" id="workspace-content" ref={main} tabIndex={-1}>
                <div className="topline">
                    <span className="eyebrow">{role === 'faculty' ? 'Faculty workspace' : 'Student workspace'}</span>
                    <span>{todayLabel(now)}</span>
                </div>
                {feedback && (
                    <div className="feedback feedback-toast" role="status" aria-live="polite">
                        <span>{feedback}</span>
                        <button type="button" aria-label="Dismiss notification" onClick={function () { setFeedback(''); }}>
                            ×
                        </button>
                    </div>
                )}
                {leaving && (
                    <ScheduleDraftGuard
                        error={draftError}
                        onSave={handleSaveDraft}
                        onDiscard={handleDiscardDraft}
                        onStay={function () { setLeaving(null); }}
                    />
                )}
                <WorkspaceTrail role={role} />
                <Outlet />
            </main>
        </div>
    );
}
