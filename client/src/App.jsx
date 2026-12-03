import React from 'react';
import { useLocation } from 'react-router-dom';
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

    componentDidUpdate(prevProps) {
        if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
            this.setState({ hasError: false });
        }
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
    const location = useLocation();
    const resetKey = `${location.pathname}${location.search}:${location.key}`;

    return (
        <ErrorBoundary resetKey={resetKey}>
            <FacultyConnectApp />
        </ErrorBoundary>
    );
}

export default App;
