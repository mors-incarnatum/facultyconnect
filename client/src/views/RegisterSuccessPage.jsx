import { Link, useLocation } from 'react-router-dom';
import AuthLayout from '../components/layout/AuthLayout.jsx';

const ROLE_COPY = {
    faculty: {
        heading: 'Faculty account created',
        action: 'publish your consultation schedule',
    },
    student: {
        heading: 'Student account created',
        action: 'find faculty and request consultations',
    },
    default: {
        heading: 'Account created',
        action: 'access your FacultyConnect workspace',
    },
};

export default function RegisterSuccessPage() {
    const { state } = useLocation();
    const copy = (state && ROLE_COPY[state.role]) || ROLE_COPY.default;
    let greeting = '';
    if (state && state.name) {
        greeting = `Welcome, ${state.name}. `;
    }
    let loginState;
    if (state) {
        loginState = { email: state.email, from: state.from };
    }

    return (
        <AuthLayout>
            <div className="auth-card">
                <span className="badge confirmed">Account created</span>
                <h1 style={{ marginTop: 14 }}>{copy.heading}</h1>
                <p className="muted">
                    {greeting}Your account is ready. Sign in to {copy.action}.
                </p>
                <div className="btn-row">
                    <Link to="/login" state={loginState} className="btn primary">
                        Sign in
                    </Link>
                    <Link to="/" className="btn">Back to home</Link>
                </div>
            </div>
        </AuthLayout>
    );
}
