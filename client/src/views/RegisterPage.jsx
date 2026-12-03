import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuthState } from '../hooks/useApp.js';
import { departments } from '../utils/presentation.js';
import Field from '../components/Field.jsx';
import AuthLayout from '../components/layout/AuthLayout.jsx';
import FormErrorSummary from '../components/FormErrorSummary.jsx';
import ClassScheduleEditor from '../components/ClassScheduleEditor.jsx';
import CourseSectionSelector from '../components/CourseSectionSelector.jsx';
import { loadCourseCatalog } from '../utils/courseCatalog.js';
import { formatSectionSchedule } from '../utils/enrollment.js';
import { validateEmail } from '../utils/validation.js';
import {
    buildRegistrationPayload,
    describeRegistrationFailure,
    getNextRegistrationStep,
    getRegistrationSubmissionErrors,
    validateAccountStep,
    validateAcademicStep,
} from '../utils/registrationForm.js';
import {
    CAMPUSES,
    YEAR_LEVELS,
    formatCompactInterval,
    hasDistinctCourseName,
    meetingDayLabel,
    modalityLabel,
} from '../../../shared/classSchedulePolicy.mjs';

const EMAIL_DEBOUNCE_MS = 250;
const SETUP_STEPS = ['Role', 'Account', 'Academic details', 'Review'];

function isAllowedReturnPath(path, targetRole) {
    if (typeof path !== 'string' || !path.startsWith(`/${targetRole}`)) {
        return false;
    }
    return ['', '/', '?'].includes(path.charAt(targetRole.length + 1));
}

function RegisterPage() {
    const { register, checkEmail, user } = useAuthState();
    const navigate = useNavigate();
    const { state } = useLocation();
    const [step, setStep] = useState(0);
    const [role, setRole] = useState(state && state.role === 'faculty'
        ? 'faculty'
        : 'student');
    const [account, setAccount] = useState({
        name: '',
        email: '',
        password: '',
        confirm: '',
    });
    const [academicByRole, setAcademicByRole] = useState({
        student: { program: '', yearLevel: '', sectionIds: [] },
        faculty: { department: departments[0], campus: CAMPUSES[0], classes: [] },
    });
    const [catalog, setCatalog] = useState([]);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState('');
    const [hasPendingClassDraft, setHasPendingClassDraft] = useState(false);
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [emailCheckMessage, setEmailCheckMessage] = useState('');
    const [emailChecking, setEmailChecking] = useState(false);
    const [emailTaken, setEmailTaken] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const emailCheckSeq = useRef(0);
    const emailTimerRef = useRef(null);
    const headingRef = useRef(null);

    const currentAcademic = academicByRole[role];

    useEffect(function () {
        reloadCatalog();
        return function () {
            if (emailTimerRef.current) {
                clearTimeout(emailTimerRef.current);
            }
        };
    }, []);

    function reloadCatalog() {
        setCatalogLoading(true);
        setCatalogError('');
        loadCourseCatalog()
            .then(function (courseSections) {
                setCatalog(courseSections);
            })
            .catch(function (err) {
                setCatalogError(err?.message || 'Unable to load course sections.');
            })
            .finally(function () {
                setCatalogLoading(false);
            });
    }

    function focusHeading() {
        requestAnimationFrame(function () {
            if (headingRef.current) {
                headingRef.current.focus();
            }
        });
    }

    function goToStep(nextStep) {
        setStep(nextStep);
        setErrors({});
        setError('');
        setHasPendingClassDraft(false);
        focusHeading();
    }

    function scheduleEmailCheck(rawValue) {
        if (emailTimerRef.current) {
            clearTimeout(emailTimerRef.current);
            emailTimerRef.current = null;
        }
        const trimmed = rawValue.trim().toLowerCase();
        const seq = ++emailCheckSeq.current;
        setError('');
        setEmailCheckMessage('');
        setEmailTaken(false);
        if (!trimmed || !validateEmail(trimmed)) {
            setEmailChecking(false);
            return;
        }
        setEmailChecking(true);
        emailTimerRef.current = setTimeout(async function () {
            emailTimerRef.current = null;
            const res = await checkEmail(trimmed);
            if (emailCheckSeq.current !== seq) {
                return;
            }
            setEmailChecking(false);
            if (res && res.available === true) {
                setEmailTaken(false);
                setEmailCheckMessage('Email is available.');
            } else if (res && res.available === false) {
                setEmailTaken(true);
                setEmailCheckMessage('');
                setErrors(function (prev) {
                    return Object.assign({}, prev, { email: 'An account with this email already exists.' });
                });
            } else {
                setEmailTaken(false);
                setEmailCheckMessage('');
            }
        }, EMAIL_DEBOUNCE_MS);
    }

    function handleAccountChange(event) {
        const { name, value } = event.target;
        setAccount(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next[name];
            if (name === 'password' || name === 'confirm') {
                delete next.confirm;
            }
            return next;
        });
        if (name === 'email') {
            scheduleEmailCheck(value);
            return;
        }
        setError('');
    }

    function handleAcademicFieldChange(name, value) {
        setAcademicByRole(function (prev) {
            return Object.assign({}, prev, {
                [role]: Object.assign({}, prev[role], { [name]: value }),
            });
        });
        setErrors(function (prev) {
            if (!prev[name]) {
                return prev;
            }
            const next = Object.assign({}, prev);
            delete next[name];
            return next;
        });
        setError('');
    }

    function handleAcademicChange(event) {
        const { name, value } = event.target;
        handleAcademicFieldChange(name, value);
    }

    function handleClassesChange(nextClasses) {
        handleAcademicFieldChange('classes', nextClasses);
    }

    function handleSectionIdsChange(sectionIds) {
        setAcademicByRole(function (prev) {
            return {
                ...prev,
                student: {
                    ...prev.student,
                    sectionIds: sectionIds,
                },
            };
        });
        setErrors(function (prev) {
            if (!prev.sectionIds) {
                return prev;
            }
            const next = { ...prev };
            delete next.sectionIds;
            return next;
        });
        setError('');
    }

    function handleRoleChange(nextRole) {
        setRole(nextRole);
        setErrors({});
        setError('');
    }

    function handleNextStep() {
        const result = getNextRegistrationStep({
            step,
            role,
            account,
            emailTaken,
            academic: currentAcademic,
            hasPendingClassDraft,
        });
        if (result.errors) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(result.errors);
            setError('');
            return;
        }
        if (result.error) return setError(result.error);
        goToStep(result.nextStep);
    }

    function handleSkipAcademic() {
        const validationErrors = validateAcademicStep(role, currentAcademic);
        if (Object.keys(validationErrors).length) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(validationErrors);
            setError('');
            return;
        }
        goToStep(3);
    }

    async function handleCreateAccount() {
        if (submitting) {
            return;
        }
        const validation = getRegistrationSubmissionErrors(role, account, emailTaken, currentAcademic);
        if (validation) {
            setStep(validation.step);
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(validation.errors);
            setError('');
            focusHeading();
            return;
        }

        const email = account.email.trim().toLowerCase();
        if (emailTimerRef.current) {
            clearTimeout(emailTimerRef.current);
            emailTimerRef.current = null;
        }
        emailCheckSeq.current += 1;
        setEmailChecking(false);
        setSubmitting(true);
        setError('');

        const payload = buildRegistrationPayload(role, account, currentAcademic);

        try {
            const res = await register(payload);
            if (!res.ok) {
                const failure = describeRegistrationFailure(res);
                if (failure.refreshCatalog) reloadCatalog();
                if (failure.fieldErrors) {
                    setStep(failure.fieldErrors.step);
                    setSubmitAttempt(function (count) { return count + 1; });
                    setErrors(failure.fieldErrors.errors);
                    setError(failure.fieldErrors.error);
                    focusHeading();
                    return;
                }
                setError(failure.message);
                return;
            }

            navigate('/register/success', {
                state: {
                    role: role,
                    name: account.name.trim(),
                    email: email,
                    from: state
                        ? state.from
                        : undefined,
                },
            });
        } finally {
            setSubmitting(false);
        }
    }

    function handleFormSubmit(event) {
        event.preventDefault();
        if (step < 3) {
            handleNextStep();
            return;
        }
        handleCreateAccount();
    }

    if (user) {
        const from = state
            ? state.from
            : undefined;
        const target = isAllowedReturnPath(from, user.role)
            ? from
            : `/${user.role}`;
        return <Navigate to={target} replace />;
    }

    const headings = [
        'How will you use FacultyConnect?',
        'Create your account',
        role === 'student'
            ? 'Set up your enrollment'
            : 'Set up your faculty record',
        'Review your account',
    ];
    const hints = [
        'Choose the workspace you need.',
        'Use your school email so your account can be matched to school records.',
        'You can finish or update this later from My profile.',
        'Check your details before creating your account.',
    ];

    const academicSummary = role === 'student'
        ? [currentAcademic.program.trim(), currentAcademic.yearLevel].filter(Boolean).join(' · ') || 'Complete later in My profile'
        : `${currentAcademic.department} · ${currentAcademic.campus}`;

    return (
        <AuthLayout>
            <form className="auth-card auth-card-wide" onSubmit={handleFormSubmit} noValidate>
                <ol className="setup-steps" aria-label="Registration progress">
                    {SETUP_STEPS.map(function (label, index) {
                        const reached = index <= step;
                        const isCurrent = index === step;
                        const isClickable = index < step && !submitting;
                        return (
                            <li
                                key={label}
                                className={reached
                                    ? 'reached'
                                    : ''}
                                aria-current={isCurrent
                                    ? 'step'
                                    : undefined}
                            >
                                {isClickable
                                ? (
                                    <button
                                        type="button"
                                        className="setup-step-btn"
                                        onClick={function () { goToStep(index); }}
                                    >
                                        {index + 1}. {label}
                                    </button>
                                )
                                : (
                                    <span>{index + 1}. {label}</span>
                                )}
                            </li>
                        );
                    })}
                </ol>

                <h1 ref={headingRef} tabIndex={-1}>{headings[step]}</h1>
                <p className="muted">{hints[step]}</p>

                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                {error && <div className="form-error" role="alert">{error}</div>}

                {step === 0 && (
                    <div className="role-choice-grid" role="group" aria-label="Account role">
                        <button
                            type="button"
                            className="role-choice"
                            aria-pressed={role === 'student'}
                            onClick={function () { handleRoleChange('student'); }}
                        >
                            <strong>Student</strong>
                            <span>Find instructors and request consultations.</span>
                        </button>
                        <button
                            type="button"
                            className="role-choice"
                            aria-pressed={role === 'faculty'}
                            onClick={function () { handleRoleChange('faculty'); }}
                        >
                            <strong>Faculty</strong>
                            <span>Publish availability and manage consultations.</span>
                        </button>
                    </div>
                )}

                {step === 1 && (
                    <div className="setup-grid">
                        <Field
                            label="Full name"
                            value={account.name}
                            name="name"
                            onChange={handleAccountChange}
                            placeholder="Alex Dela Cruz"
                            autoComplete="name"
                            error={errors.name}
                            maxLength={100}
                            required
                        />
                        <div>
                            <Field
                                label="School email"
                                type="email"
                                value={account.email}
                                name="email"
                                onChange={handleAccountChange}
                                placeholder={role === 'student'
                                    ? 'firstname_lastname@dlsu.edu.ph'
                                    : 'firstname.lastname@dlsu.edu.ph'}
                                autoComplete="email"
                                spellCheck={false}
                                aria-busy={emailChecking}
                                error={errors.email}
                                maxLength={254}
                                required
                            />
                            {(emailChecking || emailCheckMessage) && (
                                <p className="muted small email-availability" role="status" aria-live="polite">
                                    {emailChecking
                                        ? 'Checking email availability…'
                                        : emailCheckMessage}
                                </p>
                            )}
                        </div>
                        <Field
                            label="Password"
                            type="password"
                            value={account.password}
                            name="password"
                            onChange={handleAccountChange}
                            autoComplete="new-password"
                            error={errors.password}
                            required
                        />
                        <Field
                            label="Confirm password"
                            type="password"
                            value={account.confirm}
                            name="confirm"
                            onChange={handleAccountChange}
                            autoComplete="new-password"
                            error={errors.confirm}
                            required
                        />
                    </div>
                )}

                {step === 2 && (
                    <div className="setup-stack">
                        {role === 'student'
                        ? (
                            <div className="setup-grid">
                                <Field
                                    label="Program"
                                    name="program"
                                    value={currentAcademic.program}
                                    onChange={handleAcademicChange}
                                    placeholder="e.g., BS Computer Science"
                                    maxLength={120}
                                    error={errors.program}
                                />
                                <Field
                                    label="Year level"
                                    as="select"
                                    name="yearLevel"
                                    value={currentAcademic.yearLevel}
                                    onChange={handleAcademicChange}
                                    error={errors.yearLevel}
                                >
                                    <option value="">Choose later</option>
                                    {YEAR_LEVELS.map(function (level) {
                                        return <option key={level} value={level}>{level}</option>;
                                    })}
                                </Field>
                            </div>
                        )
                        : (
                            <div className="setup-grid">
                                <Field
                                    label="Department"
                                    as="select"
                                    name="department"
                                    value={currentAcademic.department}
                                    onChange={handleAcademicChange}
                                    error={errors.department}
                                    required
                                >
                                    {departments.map(function (dept) {
                                        return <option key={dept} value={dept}>{dept}</option>;
                                    })}
                                </Field>
                                <Field
                                    label="Campus"
                                    as="select"
                                    name="campus"
                                    value={currentAcademic.campus}
                                    onChange={handleAcademicChange}
                                    error={errors.campus}
                                    required
                                >
                                    {CAMPUSES.map(function (campus) {
                                        return <option key={campus} value={campus}>{campus}</option>;
                                    })}
                                </Field>
                            </div>
                        )}

                        {role === 'student'
                        ? (
                            <CourseSectionSelector
                                selectedIds={currentAcademic.sectionIds}
                                onChange={handleSectionIdsChange}
                                catalog={catalog}
                                catalogLoading={catalogLoading}
                                catalogError={catalogError}
                                onRetryCatalog={reloadCatalog}
                                disabled={submitting}
                                error={errors.sectionIds}
                            />
                        )
                        : (
                            <>
                                <ClassScheduleEditor
                                    role={role}
                                    classes={currentAcademic.classes}
                                    onChange={handleClassesChange}
                                    onPendingDraftChange={setHasPendingClassDraft}
                                    disabled={submitting}
                                />
                                {errors.classes && (
                                    <div className="form-error" role="alert">{errors.classes}</div>
                                )}
                            </>
                        )}
                    </div>
                )}

                {step === 3 && (
                    <dl className="review-list">
                        <div className="review-item">
                            <div className="review-item-head">
                                <dt>Account</dt>
                                <button
                                    type="button"
                                    className="btn sm"
                                    disabled={submitting}
                                    aria-label="Edit account details"
                                    onClick={function () { goToStep(1); }}
                                >
                                    Edit
                                </button>
                            </div>
                            <dd>
                                {account.name.trim()} · {account.email.trim().toLowerCase()} · {role === 'student'
                                    ? 'Student'
                                    : 'Faculty'}
                            </dd>
                        </div>

                        <div className="review-item">
                            <div className="review-item-head">
                                <dt>Academic details</dt>
                                <button
                                    type="button"
                                    className="btn sm"
                                    disabled={submitting}
                                    aria-label="Edit academic details"
                                    onClick={function () { goToStep(2); }}
                                >
                                    Edit
                                </button>
                            </div>
                            <dd>{academicSummary}</dd>
                        </div>

                        <div className="review-item">
                            <div className="review-item-head">
                                <dt>{role === 'student'
                                    ? 'Enrollment'
                                    : 'Teaching load'}</dt>
                                <button
                                    type="button"
                                    className="btn sm"
                                    disabled={submitting}
                                    aria-label="Edit classes"
                                    onClick={function () { goToStep(2); }}
                                >
                                    Edit
                                </button>
                            </div>
                            <dd>
                                {role === 'student'
                                    ? (
                                    currentAcademic.sectionIds.length
                                    ? (
                                        <ul className="review-class-list">
                                            {currentAcademic.sectionIds.map(function (sectionId) {
                                                const sec = catalog.find(function (item) { return item.id === sectionId; });
                                                if (!sec) {
                                                    return <li key={sectionId}>Section {sectionId}</li>;
                                                }
                                                return (
                                                    <li key={sec.id}>
                                                        <strong>{sec.courseCode} · {sec.section}</strong>
                                                        {hasDistinctCourseName(sec)
                                                            ? ` — ${sec.courseName}`
                                                            : ''}
                                                        {sec.facultyName
                                                            ? ` · ${sec.facultyName}`
                                                            : ''}
                                                        {formatSectionSchedule(sec)
                                                            ? ` · ${formatSectionSchedule(sec)}`
                                                            : ''}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )
                                    : (
                                        'No course sections selected yet'
                                    )
                                )
                                    : currentAcademic.classes.length
                                        ? (
                                    <ul className="review-class-list">
                                        {currentAcademic.classes.map(function (entry, index) {
                                            return (
                                                <li key={`${entry.courseCode}-${entry.section}-${index}`}>
                                                    <strong>{entry.courseCode} · {entry.section}</strong> — {meetingDayLabel(entry.meetingDays)} · {formatCompactInterval(entry.startTime, entry.endTime)} · {modalityLabel(entry.mode)} · {entry.campus} · {entry.room}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )
                                        : (
                                    'No classes added yet'
                                )}
                            </dd>
                        </div>
                    </dl>
                )}

                <div className="setup-footer">
                    {step > 0 && (
                        <button
                            type="button"
                            className="btn setup-back"
                            disabled={submitting}
                            onClick={function () { goToStep(step - 1); }}
                        >
                            Back
                        </button>
                    )}
                    {step === 2 && (
                        <button
                            type="button"
                            className="btn"
                            disabled={submitting}
                            onClick={handleSkipAcademic}
                        >
                            Skip for now
                        </button>
                    )}
                    <button className="btn primary" type="submit" disabled={submitting}>
                        {step === 3
                            ? (submitting
                                ? 'Creating account…'
                                : 'Create account')
                            : 'Continue'}
                    </button>
                </div>

                {step === 3 && (
                    <p className="hint">After creating your account, sign in to continue.</p>
                )}
                <p className="foot"><Link to="/login" state={state}>Already have an account? Sign in</Link></p>
            </form>
        </AuthLayout>
    );
}

export default RegisterPage;
