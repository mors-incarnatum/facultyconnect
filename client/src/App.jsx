import React from 'react';
import FacultyConnectApp from './views/FacultyConnectApp.jsx';
import ErrorPage from './views/ErrorPage.jsx';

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
                <ErrorPage status={500} onRetry={this.handleReload} />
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
