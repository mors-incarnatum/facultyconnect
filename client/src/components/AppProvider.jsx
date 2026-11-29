import { AppContext } from '../hooks/useApp.js';
import { useAppState } from '../hooks/useAppState.js';

function AppProvider({ children }) {
    const value = useAppState();

    let content = children;
    if (value.loading) {
        content = (
            <main className="main" role="status" aria-busy="true">
                <p className="muted">Loading FacultyConnect…</p>
            </main>
        );
    } else if (value.loadError) {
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

    return <AppContext.Provider value={value}>{content}</AppContext.Provider>;
}

export default AppProvider;
