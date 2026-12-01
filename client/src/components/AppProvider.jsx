import {
    AppointmentDataContext,
    AuthContext,
    ClockContext,
    FacultyRecordsContext,
    FacultyWorkspaceContext,
    FeedbackContext,
    StudentRecordsContext,
    StudentWorkspaceContext,
    WorkspaceControlContext,
} from '../hooks/useApp.js';
import { useAppState } from '../hooks/useAppState.js';
import { useLocation } from 'react-router-dom';
import StatusState from './StatusState.jsx';
import ErrorPage from '../views/ErrorPage.jsx';

function AppProvider({ children }) {
    const value = useAppState();
    const location = useLocation();
    const keepLoginVisible = location.pathname === '/login' && value.signInHydrationFailed;

    let content = children;
    if (value.loading && !keepLoginVisible) {
        content = (
            <StatusState
                layout="page"
                tone="loading"
                eyebrow="Please wait"
                title="Loading FacultyConnect"
                description="Preparing your workspace, schedules, and appointments…"
                hint="This will only take a moment."
            />
        );
    } else if (value.loadError && !keepLoginVisible) {
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        content = <ErrorPage status={503} variant={offline ? 'offline' : undefined} onRetry={value.reload} />;
    }

    const contexts = value.contexts;

    return (
        <WorkspaceControlContext.Provider value={contexts.workspaceControl}>
            <AuthContext.Provider value={contexts.auth}>
                <FacultyRecordsContext.Provider value={contexts.facultyRecords}>
                    <StudentRecordsContext.Provider value={contexts.studentRecords}>
                        <ClockContext.Provider value={contexts.clock}>
                            <FeedbackContext.Provider value={contexts.feedback}>
                                <AppointmentDataContext.Provider value={contexts.appointmentData}>
                                    <StudentWorkspaceContext.Provider value={contexts.studentWorkspace}>
                                        <FacultyWorkspaceContext.Provider value={contexts.facultyWorkspace}>
                                            {value.logoutError && (
                                                <div className="system-banner" role="alert">
                                                    <div className="system-banner-body">
                                                        <span>{value.logoutError}</span>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="btn sm"
                                                        onClick={value.retrySignOut}
                                                        disabled={value.logoutPending}
                                                    >
                                                        {value.logoutPending ? 'Retrying…' : 'Retry sign out'}
                                                    </button>
                                                </div>
                                            )}
                                            {content}
                                        </FacultyWorkspaceContext.Provider>
                                    </StudentWorkspaceContext.Provider>
                                </AppointmentDataContext.Provider>
                            </FeedbackContext.Provider>
                        </ClockContext.Provider>
                    </StudentRecordsContext.Provider>
                </FacultyRecordsContext.Provider>
            </AuthContext.Provider>
        </WorkspaceControlContext.Provider>
    );
}

export default AppProvider;
