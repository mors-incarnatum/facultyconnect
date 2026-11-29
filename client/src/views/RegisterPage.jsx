import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../hooks/useApp.js';
import { departments } from '../utils/presentation.js';
import Field from '../components/Field.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';

const DUPLICATE_EMAIL_ERROR = 'An account with that email address already exists.';
const EMAIL_DEBOUNCE_MS = 250;

function isAllowedReturnPath(path, targetRole) {
    if (typeof path !== 'string' || !path.startsWith(`/${targetRole}`)) {
        return false;
    }
    return ['', '/', '?'].includes(path.charAt(targetRole.length + 1));
}

function validateRegistrationForm(form) {
    const email = form.email.trim();
    if (!form.name.trim() || !email || !form.password) {
        return 'Please complete every field.';
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
        return 'Enter a valid email address.';
    }
    if (form.password.length < 8) {
        return 'Use a password with at least 8 characters.';
    }
    if (form.password !== form.confirm) {
        return 'Passwords do not match.';
    }
    return '';
}

function RegisterPage() {
    const { register, checkEmail, user } = useApp();
    const navigate = useNavigate();
    const { state } = useLocation();
    const [role, setRole] = useState(state && state.role === 'faculty' ? 'faculty' : 'student');
    const [form, setForm] = useState({
        name: '',
        email: '',
        password: '',
        confirm: '',
        department: departments[0],
    });
    const [error, setError] = useState('');
    const [emailTaken, setEmailTaken] = useState(false);
    const [emailChecking, setEmailChecking] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const emailCheckSeq = useRef(0);
    const emailTimerRef = useRef(null);

    useEffect(function () {
        return function () {
            if (emailTimerRef.current) {
                clearTimeout(emailTimerRef.current);
            }
        };
    }, []);

    function scheduleEmailCheck(rawValue) {
        if (emailTimerRef.current) {
            clearTimeout(emailTimerRef.current);
            emailTimerRef.current = null;
        }
        const trimmed = rawValue.trim();
        const seq = ++emailCheckSeq.current;
        if (!trimmed) {
            setEmailTaken(false);
            setEmailChecking(false);
            setError('');
            return;
        }
        setEmailTaken(false);
        setEmailChecking(true);
        setError('');
        emailTimerRef.current = setTimeout(async function () {
            emailTimerRef.current = null;
            const res = await checkEmail(trimmed);
            if (emailCheckSeq.current !== seq) {
                return;
            }
            setEmailChecking(false);
            if (res && res.exists) {
                setEmailTaken(true);
                setError(DUPLICATE_EMAIL_ERROR);
            }
        }, EMAIL_DEBOUNCE_MS);
    }

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        if (name === 'email') {
            scheduleEmailCheck(value);
            return;
        }
        if (!emailTaken) {
            setError('');
        }
    }

    function handleRoleChange(nextRole) {
        setRole(nextRole);
        if (!emailTaken) {
            setError('');
        }
    }

    async function verifyEmailBeforeSubmit(email) {
        if (emailTimerRef.current) {
            clearTimeout(emailTimerRef.current);
            emailTimerRef.current = null;
        }
        const seq = ++emailCheckSeq.current;
        setEmailChecking(true);
        try {
            const res = await checkEmail(email);
            if (emailCheckSeq.current === seq && res && res.exists) {
                setEmailTaken(true);
                return true;
            }
            return false;
        } finally {
            if (emailCheckSeq.current === seq) {
                setEmailChecking(false);
            }
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        if (emailTaken) {
            setError(DUPLICATE_EMAIL_ERROR);
            return;
        }
        const validationError = validateRegistrationForm(form);
        if (validationError) {
            setError(validationError);
            return;
        }

        const email = form.email.trim();
        setSubmitting(true);
        try {
            if (emailChecking || emailTimerRef.current) {
                const exists = await verifyEmailBeforeSubmit(email);
                if (exists) {
                    setError(DUPLICATE_EMAIL_ERROR);
                    return;
                }
            }
            const res = await register({
                role: role,
                name: form.name.trim(),
                email: email,
                department: form.department,
                password: form.password,
            });
            if (!res.ok) {
                setError(res.error);
                return;
            }

            navigate('/register/success', {
                state: {
                    role: role,
                    name: form.name.trim(),
                    email: email,
                    from: state ? state.from : undefined,
                },
            });
        } finally {
            setSubmitting(false);
        }
    }

    if (user) {
        const from = state ? state.from : undefined;
        const target = isAllowedReturnPath(from, user.role) ? from : `/${user.role}`;
        return <Navigate to={target} replace />;
    }

    return (
        <AuthLayout>
            <form className="auth-card" onSubmit={handleSubmit} noValidate>
                <h1>Create your account</h1>
                <p className="muted">Choose your role and enter your account details.</p>
                <div className="toggle" role="group" aria-label="Account role">
                    <button
                        type="button"
                        aria-pressed={role === 'student'}
                        onClick={function () { handleRoleChange('student'); }}
                    >
                        Student
                    </button>
                    <button
                        type="button"
                        aria-pressed={role === 'faculty'}
                        onClick={function () { handleRoleChange('faculty'); }}
                    >
                        Faculty
                    </button>
                </div>
                {error && <div className="form-error" role="alert">{error}</div>}
                <Field label="Full name" value={form.name} name="name" onChange={handleChange} placeholder="Alex Dela Cruz" autoComplete="name" />
                <Field
                    label="Email address"
                    type="email"
                    value={form.email}
                    name="email"
                    onChange={handleChange}
                    placeholder={role === 'student' ? 'firstname_lastname@dlsu.edu.ph' : 'firstname.lastname@dlsu.edu.ph'}
                    autoComplete="email"
                    spellCheck={false}
                    error={emailTaken ? DUPLICATE_EMAIL_ERROR : undefined}
                />
                {role === 'faculty' && (
                    <Field label="Department" as="select" value={form.department} name="department" onChange={handleChange}>
                        {departments.map(function (d) {
                            return <option key={d} value={d}>{d}</option>;
                        })}
                    </Field>
                )}
                <Field label="Password" type="password" value={form.password} name="password" onChange={handleChange} autoComplete="new-password" />
                <Field label="Confirm password" type="password" value={form.confirm} name="confirm" onChange={handleChange} autoComplete="new-password" />
                <button className="btn primary block" type="submit" disabled={emailTaken || submitting}>
                    {submitting ? 'Creating account…' : 'Create account'}
                </button>
                <p className="hint">After creating your account, sign in to continue.</p>
                <p className="foot"><Link to="/login" state={state}>Already have an account? Sign in</Link></p>
            </form>
        </AuthLayout>
    );
}

export default RegisterPage;
