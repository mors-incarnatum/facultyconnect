import { AppContext } from '../hooks/useApp.js';
import { useAppState } from '../hooks/useAppState.js';
import { useLocation } from 'react-router-dom';

function AppProvider({ children }) {
    const value = useAppState();
    const location = useLocation();
    const keepLoginVisible = location.pathname === '/login' && value.signInHydrationFailed;

    let content = children;
    if (value.loading) {
        content = (
            <main className="main" role="status" aria-busy="true">
                <p className="muted">Loading FacultyConnect…</p>
            </main>
        );
    } else if (value.loadError && !keepLoginVisible) {
        content = (
            <main className="main" role="alert">
                <div className="card empty">
                    <h1>Unable to load FacultyConnect</h1>
                    <p className="muted">{value.loadError}</p>
                    {typeof value.reload === 'function' && (
                        <div className="btn-row">
                            <button type="button" className="btn primary" onClick={value.reload}>
                                Retry
                            </button>
                        </div>
                    )}
                </div>
            </main>
        );
    }

    return (
        <AppContext.Provider value={value}>
            {value.logoutError && (
                <div className="form-error" role="alert" style={{ margin: '12px 20px' }}>
                    <span>{value.logoutError}</span>
                    <button
                        type="button"
                        className="btn"
                        onClick={value.retrySignOut}
                        disabled={value.logoutPending}
                        style={{ marginLeft: 12 }}
                    >
                        {value.logoutPending ? 'Retrying…' : 'Retry sign out'}
                    </button>
                </div>
            )}
            {content}
        </AppContext.Provider>
    );
}

export default AppProvider;
