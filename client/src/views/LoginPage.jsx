import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuthState, useWorkspaceControl } from '../hooks/useApp.js';
import Field from '../components/Field.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';
import FormErrorSummary from '../components/FormErrorSummary.jsx';
import { validateEmail, utf8ByteLength, normalizeFieldErrors } from '../utils/validation.js';
import { isAllowedReturnPath } from '../utils/accountIdentity.js';

function LoginPage() {
    const { signIn, user } = useAuthState();
    const { loading, loadError, reload } = useWorkspaceControl();
    const navigate = useNavigate();
    const location = useLocation();
    const [form, setForm] = useState({
        email: (location.state && location.state.email) || '',
        password: '',
    });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [retryingHydration, setRetryingHydration] = useState(false);

    function destination(role) {
        let from;
        if (location.state) {
            from = location.state.from;
        }
        if (isAllowedReturnPath(from, role)) {
            return from;
        }
        return `/${role}`;
    }

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next[name];
            return next;
        });
        setError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        const email = form.email.trim().toLowerCase();
        const nextErrors = {};
        if (!email) {
            nextErrors.email = 'Enter your email address.';
        } else if (!validateEmail(email)) {
            nextErrors.email = 'Enter a valid email address.';
        }
        if (!form.password) {
            nextErrors.password = 'Enter your password.';
        } else if (utf8ByteLength(form.password) > 72) {
            nextErrors.password = 'Password is too long. Use a shorter password.';
        }
        if (Object.keys(nextErrors).length) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(nextErrors);
            setError('');
            return;
        }
        setSubmitting(true);
        try {
            const res = await signIn(email, form.password);
            if (!res.ok) {
                if (res.fieldErrors && Object.keys(res.fieldErrors).length) {
                    setSubmitAttempt(function (count) { return count + 1; });
                    setErrors(normalizeFieldErrors(res.fieldErrors));
                    return;
                }
                setError(res.error);
                return;
            }
            navigate(destination(res.role), { replace: true });
        } finally {
            setSubmitting(false);
        }
    }

    async function retryWorkspace() {
        if (retryingHydration || !user) {
            return;
        }
        setRetryingHydration(true);
        setError('');
        try {
            const result = await reload();
            if (result && result.ok === false) {
                setError(result.error || loadError || 'Your workspace could not be loaded. Try again.');
            }
        } finally {
            setRetryingHydration(false);
        }
    }

    const workspaceReady = Boolean(user && !loading && !loadError);
    if (workspaceReady && !error) {
        return <Navigate to={destination(user.role)} replace />;
    }

    let retryLabel = 'Retry workspace load';
    if (retryingHydration) {
        retryLabel = 'Retrying…';
    }
function shouldShowHydrationError(user, error, loadError) {
    if (!user) {
        return false;
    }
    if (error) {
        return true;
    }
    return Boolean(loadError);
}

    let submitLabel = 'Sign in';
    if (submitting) {
        submitLabel = 'Signing in…';
    }

    return (
        <AuthLayout>
            <form className="auth-card" onSubmit={handleSubmit} noValidate>
                <h1>Welcome back</h1>
                <p className="muted">Sign in with your account email and password.</p>
                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                {error && !user && <div className="form-error" role="alert">{error}</div>}
                {shouldShowHydrationError(user, error, loadError) && (
                    <div className="form-error" role="alert">
                        {loadError || error}
                        <button className="btn" type="button" onClick={retryWorkspace} disabled={retryingHydration} style={{ marginLeft: 8 }}>
                            {retryLabel}
                        </button>
                    </div>
                )}
                <Field name="email" label="Email address" type="email" value={form.email} onChange={handleChange} autoComplete="username" spellCheck={false} error={errors.email} maxLength={254} required />
                <Field name="password" label="Password" type="password" value={form.password} onChange={handleChange} autoComplete="current-password" error={errors.password} required />
                <button className="btn primary block" type="submit" disabled={submitting}>
                    {submitLabel}
                </button>
                <p className="hint">Your account role determines the workspace you can access.</p>

                <p className="foot"><Link to="/register" state={location.state}>New to FacultyConnect? Register</Link></p>
            </form>
        </AuthLayout>
    );
}

export default LoginPage;
