import React from 'react';
import FacultyConnectApp from './views/FacultyConnectApp.jsx';

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
        this.handleReload = this.handleReload.bind(this);
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error, info) {
        console.error('Unhandled render error:', error, info);
    }

    handleReload() {
        window.location.reload();
    }

    render() {
        if (this.state.hasError) {
            return (
                <main className="main" role="alert" style={{ maxWidth: 560, margin: '48px auto' }}>
                    <div className="card">
                        <h1 style={{ fontSize: 28, marginBottom: 12 }}>Something went wrong</h1>
                        <p className="muted" style={{ marginBottom: 20 }}>
                            An unexpected error interrupted this page. Reload the application to try again.
                        </p>
                        <button type="button" className="btn primary" onClick={this.handleReload}>
                            Reload
                        </button>
                    </div>
                </main>
            );
        }

        return this.props.children;
    }
}

function App() {
    return (
        <ErrorBoundary>
            <FacultyConnectApp />
        </ErrorBoundary>
    );
}

export default App;
