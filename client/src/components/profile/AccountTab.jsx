import { useState } from 'react';
import { useAuthState, useFeedback } from '../../hooks/useApp.js';
import { normalizeFieldErrors } from '../../utils/validation.js';
import { newPasswordError } from '../../../../shared/passwordPolicy.mjs';
import Field from '../Field.jsx';
import FormErrorSummary from '../FormErrorSummary.jsx';

const EMPTY_PASSWORD_FORM = {
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
};

function hasConfirmPasswordError(fieldErrors) {
    if (!fieldErrors) {
        return false;
    }
    if (typeof fieldErrors.confirmPassword !== 'string') {
        return false;
    }
    return fieldErrors.confirmPassword.length > 0;
}

function normalizePasswordFieldErrors(fieldErrors) {
    const normalized = normalizeFieldErrors(fieldErrors);
    if (hasConfirmPasswordError(fieldErrors)) {
        normalized.confirmPassword = fieldErrors.confirmPassword;
        delete normalized.confirm;
    }
    return normalized;
}

function validatePasswordForm(form) {
    const nextErrors = {};
    if (!form.currentPassword) {
        nextErrors.currentPassword = 'Enter your current password.';
    }
    let passwordError = 'Enter a new password.';
    if (form.newPassword) {
        passwordError = newPasswordError(form.newPassword);
    }
    if (passwordError) {
        nextErrors.newPassword = passwordError;
    } else if (form.newPassword === form.currentPassword) {
        nextErrors.newPassword = 'Choose a new password different from your current password.';
    }
    if (!form.confirmPassword) {
        nextErrors.confirmPassword = 'Confirm your new password.';
    } else if (form.confirmPassword !== form.newPassword) {
        nextErrors.confirmPassword = 'Passwords must match.';
    }
    return nextErrors;
}

/**
 * Account security tab displaying read-only identity metadata and password change form.
 */
export default function AccountTab({ profileUser, isStudent }) {
    const { changePassword } = useAuthState();
    const { setFeedback } = useFeedback();

    const [showPasswordForm, setShowPasswordForm] = useState(false);
    const [passwordForm, setPasswordForm] = useState(EMPTY_PASSWORD_FORM);
    const [passwordErrors, setPasswordErrors] = useState({});
    const [passwordError, setPasswordError] = useState('');
    const [passwordAttempt, setPasswordAttempt] = useState(0);
    const [savingPassword, setSavingPassword] = useState(false);

    function handleFieldChange(event) {
        const { name, value } = event.target;
        setPasswordForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setPasswordErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next[name];
            if (name === 'newPassword' || name === 'confirmPassword') {
                delete next.confirmPassword;
            }
            return next;
        });
        setPasswordError('');
    }

    function handleCancel() {
        setShowPasswordForm(false);
        setPasswordForm(EMPTY_PASSWORD_FORM);
        setPasswordErrors({});
        setPasswordError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (savingPassword) {
            return;
        }
        const nextErrors = validatePasswordForm(passwordForm);
        if (Object.keys(nextErrors).length) {
            setPasswordAttempt(function (count) { return count + 1; });
            setPasswordErrors(nextErrors);
            setPasswordError('');
            return;
        }

        setSavingPassword(true);
        setPasswordError('');
        try {
            const res = await changePassword({
                currentPassword: passwordForm.currentPassword,
                newPassword: passwordForm.newPassword,
                confirmPassword: passwordForm.confirmPassword,
            });
            if (!res.ok) {
                if (res.fieldErrors && Object.keys(res.fieldErrors).length) {
                    setPasswordAttempt(function (count) { return count + 1; });
                    setPasswordErrors(normalizePasswordFieldErrors(res.fieldErrors));
                } else {
                    setPasswordError(res.error || 'Unable to update password.');
                }
                return;
            }
            handleCancel();
            setFeedback('Password updated.');
        } finally {
            setSavingPassword(false);
        }
    }

    let roleLabel = 'Faculty';
    if (isStudent) {
        roleLabel = 'Student';
    }
    let submitLabel = 'Update password';
    if (savingPassword) {
        submitLabel = 'Updating…';
    }

    return (
        <section
            id="profile-panel-account"
            role="tabpanel"
            aria-labelledby="profile-tab-account"
            className="card profile-panel"
        >
            <div className="profile-section-head">
                <div>
                    <h2>Account &amp; security</h2>
                    <p className="muted small">Manage your sign-in details and password.</p>
                </div>
            </div>

            <div className="account-details-list">
                <div className="account-detail-row">
                    <div>
                        <h3>School email</h3>
                        <p className="muted small">Locked after registration.</p>
                    </div>
                    <div className="account-detail-end">
                        <span className="account-detail-value">{(profileUser && profileUser.email) || '—'}</span>
                        <span className="profile-meta-pill">Locked</span>
                    </div>
                </div>

                <div className="account-detail-row">
                    <div>
                        <h3>Account role</h3>
                        <p className="muted small">Determines your workspace tools and permissions.</p>
                    </div>
                    <div className="account-detail-end">
                        <span className="badge">{roleLabel}</span>
                    </div>
                </div>

                <div className="account-detail-row account-detail-row-stack">
                    <div className="account-password-head">
                        <div>
                            <h3>Password</h3>
                            <p className="muted small">Update your password by verifying your current password.</p>
                        </div>
                        {!showPasswordForm && (
                            <button
                                type="button"
                                className="btn"
                                onClick={function () { setShowPasswordForm(true); }}
                            >
                                Change password
                            </button>
                        )}
                    </div>

                    {showPasswordForm && (
                        <form className="account-password-form" onSubmit={handleSubmit} noValidate>
                            <FormErrorSummary errors={passwordErrors} submitAttempt={passwordAttempt} />
                            {passwordError && <div className="form-error" role="alert">{passwordError}</div>}

                            <div className="setup-grid">
                                <Field
                                    className="class-field-wide"
                                    label="Current password"
                                    type="password"
                                    name="currentPassword"
                                    value={passwordForm.currentPassword}
                                    onChange={handleFieldChange}
                                    autoComplete="current-password"
                                    error={passwordErrors.currentPassword}
                                    required
                                />
                                <Field
                                    label="New password"
                                    type="password"
                                    name="newPassword"
                                    value={passwordForm.newPassword}
                                    onChange={handleFieldChange}
                                    autoComplete="new-password"
                                    error={passwordErrors.newPassword}
                                    required
                                />
                                <Field
                                    label="Confirm new password"
                                    type="password"
                                    name="confirmPassword"
                                    value={passwordForm.confirmPassword}
                                    onChange={handleFieldChange}
                                    autoComplete="new-password"
                                    error={passwordErrors.confirmPassword}
                                    required
                                />
                            </div>
                            <p className="muted small account-password-hint">
                                Use at least 8 characters, including a non-whitespace character.
                            </p>

                            <div className="btn-row">
                                <button type="submit" className="btn primary" disabled={savingPassword}>
                                    {submitLabel}
                                </button>
                                <button
                                    type="button"
                                    className="btn"
                                    disabled={savingPassword}
                                    onClick={handleCancel}
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </section>
    );
}
