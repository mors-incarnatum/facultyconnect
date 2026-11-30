import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../hooks/useApp.js';
import { departments } from '../utils/presentation.js';
import Field from '../components/Field.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';
import FormErrorSummary from '../components/FormErrorSummary.jsx';
import { validateEmail, utf8ByteLength, normalizeFieldErrors } from '../utils/validation.js';

const DUPLICATE_EMAIL_ERROR = 'An account with that email address already exists.';
const EMAIL_DEBOUNCE_MS = 250;

function isAllowedReturnPath(path, targetRole) {
    if (typeof path !== 'string' || !path.startsWith(`/${targetRole}`)) {
        return false;
    }
    return ['', '/', '?'].includes(path.charAt(targetRole.length + 1));
}

function validateRegistrationForm(form, role) {
    const errors = {};
    if (!form.name.trim()) errors.name = 'Enter your name.';
    else if (form.name.trim().length > 100) errors.name = 'Name must be 100 characters or fewer.';
    const email = form.email.trim();
    if (!email) errors.email = 'Enter your email address.';
    else if (!validateEmail(email)) errors.email = 'Enter a valid email address (maximum 254 characters).';
    if (role === 'faculty' && !form.department) errors.department = 'Choose a department.';
    if (!form.password) errors.password = 'Enter a password.';
    else if (form.password.length < 8) errors.password = 'Use a password with at least 8 characters.';
    else if (utf8ByteLength(form.password) > 72) errors.password = 'Password must be no more than 72 UTF-8 bytes.';
    if (!form.confirm) errors.confirm = 'Confirm your password.';
    else if (form.password !== form.confirm) errors.confirm = 'Passwords do not match.';
    return errors;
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
    const [errors, setErrors] = useState({});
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
        const trimmed = rawValue.trim().toLowerCase();
        const seq = ++emailCheckSeq.current;
        if (!trimmed || !validateEmail(trimmed)) {
            setEmailTaken(false);
            setEmailChecking(false);
            if (!trimmed) setError('');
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
            } else if (res && res.error) {
                setError(res.error);
            }
        }, EMAIL_DEBOUNCE_MS);
    }

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next[name];
            if (name === 'password' || name === 'confirm') delete next.confirm;
            return next;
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
        setErrors(function (prev) {
            const next = Object.assign({}, prev);
            if (nextRole !== 'faculty') delete next.department;
            return next;
        });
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
        const validationErrors = validateRegistrationForm(form, role);
        if (emailTaken) validationErrors.email = DUPLICATE_EMAIL_ERROR;
        if (Object.keys(validationErrors).length) {
            setErrors(validationErrors);
            setError('');
            return;
        }

        const email = form.email.trim().toLowerCase();
        setSubmitting(true);
        try {
            if (emailChecking || emailTimerRef.current) {
                const exists = await verifyEmailBeforeSubmit(email);
                if (exists) {
                    setErrors(function (current) { return Object.assign({}, current, { email: DUPLICATE_EMAIL_ERROR }); });
                    return;
                }
            }
            if (!emailTaken) {
                const availability = await checkEmail(email);
                if (availability.error) {
                    setError(availability.error);
                    return;
                }
                if (availability.exists) {
                    setEmailTaken(true);
                    setErrors(function (current) { return Object.assign({}, current, { email: DUPLICATE_EMAIL_ERROR }); });
                    return;
                }
            }
            const res = await register({
                role: role,
                name: form.name.trim(),
                email: email,
                department: form.department,
                password: form.password,
                confirmPassword: form.confirm,
            });
            if (!res.ok) {
                if (res.fieldErrors && Object.keys(res.fieldErrors).length) {
                    setErrors(normalizeFieldErrors(res.fieldErrors));
                    setError('');
                    return;
                }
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
                <FormErrorSummary errors={errors} />
                {error && <div className="form-error" role="alert">{error}</div>}
                <Field label="Full name" value={form.name} name="name" onChange={handleChange} placeholder="Alex Dela Cruz" autoComplete="name" error={errors.name} maxLength={100} required />
                <Field
                    label="Email address"
                    type="email"
                    value={form.email}
                    name="email"
                    onChange={handleChange}
                    placeholder={role === 'student' ? 'firstname_lastname@dlsu.edu.ph' : 'firstname.lastname@dlsu.edu.ph'}
                    autoComplete="email"
                    spellCheck={false}
                    aria-busy={emailChecking}
                    error={errors.email || (emailTaken ? DUPLICATE_EMAIL_ERROR : undefined)}
                    maxLength={254}
                    required
                />
                {emailChecking && <p className="muted small" role="status">Checking email availability…</p>}
                {role === 'faculty' && (
                    <Field label="Department" as="select" value={form.department} name="department" onChange={handleChange} error={errors.department} required>
                        {departments.map(function (d) {
                            return <option key={d} value={d}>{d}</option>;
                        })}
                    </Field>
                )}
                <Field label="Password" type="password" value={form.password} name="password" onChange={handleChange} autoComplete="new-password" error={errors.password} required />
                <Field label="Confirm password" type="password" value={form.confirm} name="confirm" onChange={handleChange} autoComplete="new-password" error={errors.confirm} required />
                <button className="btn primary block" type="submit" disabled={emailChecking || emailTaken || submitting}>
                    {submitting ? 'Creating account…' : 'Create account'}
                </button>
                <p className="hint">After creating your account, sign in to continue.</p>
                <p className="foot"><Link to="/login" state={state}>Already have an account? Sign in</Link></p>
            </form>
        </AuthLayout>
    );
}

export default RegisterPage;
