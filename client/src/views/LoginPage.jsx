import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../hooks/useApp.js';
import Field from '../components/Field.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';

function isAllowedReturnPath(path, role) {
    if (typeof path !== 'string' || !path.startsWith(`/${role}`)) {
        return false;
    }
    return ['', '/', '?'].includes(path.charAt(role.length + 1));
}

function LoginPage() {
    const { signIn, user } = useApp();
    const navigate = useNavigate();
    const location = useLocation();
    const [form, setForm] = useState({
        email: (location.state && location.state.email) || '',
        password: '',
    });
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    function destination(role) {
        const from = location.state ? location.state.from : undefined;
        return isAllowedReturnPath(from, role) ? from : `/${role}`;
    }

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        const email = form.email.trim();
        if (!email || !form.password) {
            setError('Enter your email address and password.');
            return;
        }
        setSubmitting(true);
        try {
            const res = await signIn(email, form.password);
            if (!res.ok) {
                setError(res.error);
                return;
            }
            navigate(destination(res.role), { replace: true });
        } finally {
            setSubmitting(false);
        }
    }

    if (user) {
        return <Navigate to={destination(user.role)} replace />;
    }

    return (
        <AuthLayout>
            <form className="auth-card" onSubmit={handleSubmit} noValidate>
                <h1>Welcome back</h1>
                <p className="muted">Sign in with your account email and password.</p>
                {error && <div className="form-error" role="alert">{error}</div>}
                <Field name="email" label="Email address" type="email" value={form.email} onChange={handleChange} autoComplete="username" spellCheck={false} />
                <Field name="password" label="Password" type="password" value={form.password} onChange={handleChange} autoComplete="current-password" />
                <button className="btn primary block" type="submit" disabled={submitting}>
                    {submitting ? 'Signing in…' : 'Sign in'}
                </button>
                <p className="hint">Your account role determines the workspace you can access.</p>

                <p className="foot"><Link to="/register" state={location.state}>New to FacultyConnect? Register</Link></p>
            </form>
        </AuthLayout>
    );
}

export default LoginPage;
