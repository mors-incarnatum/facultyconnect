import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuthState, useFeedback } from '../../hooks/useApp.js';
import { normalizeFieldErrors } from '../../utils/validation.js';
import { PhotoCropSession } from '../../utils/photoCropSession.js';
import { AVATAR_PRESETS } from '../../../../shared/classSchedulePolicy.mjs';
import Avatar from '../Avatar.jsx';
import Field from '../Field.jsx';
import FormErrorSummary from '../FormErrorSummary.jsx';
import ProfilePhotoModal from './ProfilePhotoModal.jsx';

const DEFAULT_PHOTO_CROP = { zoom: 1, horizontal: 50, vertical: 50 };
const MANAGED_PHOTO_PATH = /^\/api\/profile-photos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERSONAL_TEXT_KEYS = [
    'name',
    'pronouns',
    'bio',
    'education',
    'motto',
    'consultationStyle',
    'consultationTip',
];

function hasNonEmptyUserString(user, key) {
    if (!user) {
        return false;
    }
    if (typeof user[key] !== 'string') {
        return false;
    }
    return user[key].length > 0;
}

function readUserString(user, key, fallback = '') {
    if (hasNonEmptyUserString(user, key)) {
        return user[key];
    }
    return fallback;
}

function readSpecialtiesText(user) {
    if (user && Array.isArray(user.specialties)) {
        return user.specialties.join(', ');
    }
    return '';
}

function readOfficeText(user) {
    const office = readUserString(user, 'office');
    if (office === 'To be announced') {
        return '';
    }
    return office;
}

function buildPersonalForm(user) {
    const form = {
        avatar: readUserString(user, 'avatar', 'Initials'),
        office: readOfficeText(user),
        specialties: readSpecialtiesText(user),
        offersGeneralConsultations: Boolean(user && user.offersGeneralConsultations),
    };
    for (const key of PERSONAL_TEXT_KEYS) {
        form[key] = readUserString(user, key);
    }
    return form;
}

function validatePersonalForm(form) {
    const nextErrors = {};
    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) {
        nextErrors.name = 'Enter a display name with at least 2 characters.';
    } else if (trimmedName.length > 100) {
        nextErrors.name = 'Display name must be 100 characters or fewer.';
    }
    if (form.pronouns.trim().length > 40) {
        nextErrors.pronouns = 'Pronouns must be 40 characters or fewer.';
    }
    return nextErrors;
}

function buildPersonalPayload(form, isStudent, photoData) {
    const payload = {
        name: form.name.trim(),
        pronouns: form.pronouns.trim(),
    };
    if (!photoData && !MANAGED_PHOTO_PATH.test(form.avatar)) {
        payload.avatar = form.avatar;
    }
    if (photoData) {
        payload.photoData = photoData;
    }
    if (isStudent) {
        return payload;
    }
    return Object.assign(payload, {
        office: form.office.trim(),
        bio: form.bio.trim(),
        specialties: form.specialties.split(',').map(function (item) { return item.trim(); }).filter(Boolean),
        education: form.education.trim(),
        motto: form.motto.trim(),
        consultationStyle: form.consultationStyle.trim(),
        consultationTip: form.consultationTip.trim(),
        offersGeneralConsultations: form.offersGeneralConsultations,
    });
}

function hasImageAvatar(avatar) {
    if (typeof avatar !== 'string') {
        return false;
    }
    return avatar.startsWith('/api/profile-photos/') || avatar.startsWith('/avatars/');
}

function buildAvatarChoices(profileUser) {
    const choices = [];
    const currentAvatar = readUserString(profileUser, 'avatar');
    if (hasImageAvatar(currentAvatar)) {
        choices.push({ value: currentAvatar, label: 'Current photo' });
    }
    for (const label of AVATAR_PRESETS) {
        choices.push({ value: label, label: label });
    }
    return choices;
}

function getPersonalCopy(isStudent, saving, isDirty) {
    let headingText = 'Directory profile';
    let subtitleText = 'These details appear on your public faculty directory profile.';
    if (isStudent) {
        headingText = 'Personal details';
        subtitleText = 'How your name and avatar appear across FacultyConnect.';
    }
    let saveButtonLabel = 'Save profile';
    if (saving) {
        saveButtonLabel = 'Saving…';
    }
    let dirtyClassName = 'profile-dirty-status';
    let dirtyText = 'All changes saved';
    if (isDirty) {
        dirtyClassName = 'profile-dirty-status is-dirty';
        dirtyText = 'Unsaved changes';
    }
    return { headingText, subtitleText, saveButtonLabel, dirtyClassName, dirtyText };
}

function AvatarPickerField({ choices, selectedAvatar, previewPerson, error, onSelect }) {
    return (
        <fieldset className="avatar-picker-fieldset class-field-wide">
            <legend className="field-label">Avatar style</legend>
            <div className="avatar-picker-grid" role="radiogroup" aria-label="Avatar style">
                {choices.map(function (choice) {
                    const selected = selectedAvatar === choice.value;
                    let optionClassName = 'avatar-picker-option';
                    if (selected) {
                        optionClassName = 'avatar-picker-option selected';
                    }
                    return (
                        <button
                            key={choice.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={optionClassName}
                            onClick={function () { onSelect(choice.value); }}
                        >
                            <Avatar
                                person={Object.assign({}, previewPerson, { avatar: choice.value })}
                                size="sm"
                            />
                            <span>{choice.label}</span>
                        </button>
                    );
                })}
            </div>
            {error && (
                <span className="field-error" role="alert">{error}</span>
            )}
        </fieldset>
    );
}

function FacultyDirectoryFields({ form, errors, onChange }) {
    return (
        <>
            <div className="profile-section-divider">
                <h3>Directory &amp; consultation details</h3>
            </div>
            <div className="setup-grid">
                <Field
                    label="Office or usual meeting location"
                    name="office"
                    value={form.office}
                    onChange={onChange}
                    placeholder="e.g., GK302A"
                    maxLength={120}
                    error={errors.office}
                />
                <Field
                    label="Specialties (comma-separated)"
                    name="specialties"
                    value={form.specialties}
                    onChange={onChange}
                    placeholder="e.g., Algorithms, Software Design"
                    maxLength={240}
                    error={errors.specialties}
                />
                <Field
                    className="class-field-wide"
                    label="Bio"
                    as="textarea"
                    name="bio"
                    value={form.bio}
                    onChange={onChange}
                    placeholder="Share your background and what you teach."
                    maxLength={600}
                    error={errors.bio}
                />
                <Field
                    label="Education"
                    name="education"
                    value={form.education}
                    onChange={onChange}
                    placeholder="e.g., M.S. Computer Science, DLSU"
                    maxLength={240}
                    error={errors.education}
                />
                <Field
                    label="Motto"
                    name="motto"
                    value={form.motto}
                    onChange={onChange}
                    maxLength={200}
                    error={errors.motto}
                />
                <Field
                    className="class-field-wide"
                    label="Consultation style"
                    name="consultationStyle"
                    value={form.consultationStyle}
                    onChange={onChange}
                    maxLength={240}
                    error={errors.consultationStyle}
                />
                <Field
                    className="class-field-wide"
                    label="Consultation tip"
                    as="textarea"
                    name="consultationTip"
                    value={form.consultationTip}
                    onChange={onChange}
                    placeholder="Tell students how to prepare before meeting."
                    maxLength={400}
                    error={errors.consultationTip}
                />
                <div className="class-field-wide">
                    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                        <input
                            type="checkbox"
                            name="offersGeneralConsultations"
                            checked={form.offersGeneralConsultations}
                            onChange={onChange}
                        />
                        <span>
                            <strong>Accept consultation requests from any student</strong>
                            <span className="muted small" style={{ display: 'block', marginTop: 4 }}>
                                When enabled, students outside your current courses can request an open consultation time.
                            </span>
                        </span>
                    </label>
                </div>
            </div>
        </>
    );
}

function PersonalPhotoControls({
    isStudent,
    photoInputRef,
    photoBusy,
    saving,
    photoData,
    avatar,
    photoError,
    onFileChange,
    onOpenEditor,
    onRemovePhoto,
}) {
    let helpText = 'Your photo appears in the public faculty directory. Choose a JPEG, PNG, or WebP image up to 10 MB, then adjust its crop before saving.';
    if (isStudent) {
        helpText = 'Choose a JPEG, PNG, or WebP image up to 10 MB. You can reposition and crop it before saving.';
    }
    const disabled = photoBusy || saving;
    let buttonClassName = 'btn sm profile-photo-file-button';
    if (disabled) {
        buttonClassName = 'btn sm profile-photo-file-button is-disabled';
    }
    let statusText = '';
    if (photoBusy) {
        statusText = 'Preparing photo…';
    }
    const canRemovePhoto = Boolean(photoData || hasImageAvatar(avatar));

    return (
        <div className="profile-photo-upload class-field-wide">
            <label className="field-label" htmlFor="profile-photo-file">Profile photo</label>
            <p id="profile-photo-help" className="muted small">{helpText}</p>
            <div className="profile-photo-controls">
                <input
                    ref={photoInputRef}
                    id="profile-photo-file"
                    className="sr-only profile-photo-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={onFileChange}
                    disabled={disabled}
                    aria-describedby="profile-photo-help profile-photo-error"
                />
                <label
                    htmlFor="profile-photo-file"
                    className={buttonClassName}
                    aria-disabled={disabled}
                >
                    Choose photo
                </label>
                {photoData && (
                    <>
                        <span className="profile-photo-ready" role="status">Photo ready</span>
                        <button type="button" className="link-btn" onClick={onOpenEditor} disabled={disabled}>
                            Adjust crop
                        </button>
                    </>
                )}
                {canRemovePhoto && (
                    <button type="button" className="link-btn danger" onClick={onRemovePhoto} disabled={disabled}>
                        Remove photo
                    </button>
                )}
            </div>
            <span id="profile-photo-status" className="muted small" aria-live="polite">{statusText}</span>
            <span id="profile-photo-error" className="field-error" role="alert">{photoError || ''}</span>
        </div>
    );
}

function PersonalFormFooter({ saving, photoBusy, isDirty, copy, onReset }) {
    return (
        <div className="profile-form-footer">
            <div className="profile-form-actions">
                <button
                    type="submit"
                    className="btn primary"
                    disabled={saving || photoBusy || !isDirty}
                >
                    {copy.saveButtonLabel}
                </button>
                {isDirty && (
                    <button
                        type="button"
                        className="btn"
                        disabled={saving}
                        onClick={onReset}
                    >
                        Reset
                    </button>
                )}
            </div>
            <span className={copy.dirtyClassName}>{copy.dirtyText}</span>
        </div>
    );
}

/**
 * Personal and directory profile editor tab with avatar selection and photo cropping.
 */
export default function PersonalTab({ profileUser, user, isStudent, onProfileSaved, onPreviewChange }) {
    const { updateProfile } = useAuthState();
    const { setFeedback } = useFeedback();

    const [form, setForm] = useState(function () { return buildPersonalForm(profileUser || user); });
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState('');
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [saving, setSaving] = useState(false);

    const [photoData, setPhotoData] = useState('');
    const [photoFile, setPhotoFile] = useState(null);
    const [photoCropState, setPhotoCropState] = useState({ crop: DEFAULT_PHOTO_CROP, rotation: 0 });
    const [photoBusy, setPhotoBusy] = useState(false);
    const [showPhotoEditor, setShowPhotoEditor] = useState(false);
    const photoWorkToken = useRef(0);
    const photoInputRef = useRef(null);

    useEffect(function () {
        setForm(buildPersonalForm(profileUser || user));
    }, [profileUser, user]);

    useEffect(function () {
        if (typeof onPreviewChange === 'function') {
            onPreviewChange({
                name: form.name,
                pronouns: form.pronouns,
                avatar: form.avatar,
                photoData: photoData,
            });
        }
    }, [form.name, form.pronouns, form.avatar, photoData, onPreviewChange]);

    const avatarChoices = useMemo(function () {
        return buildAvatarChoices(profileUser);
    }, [profileUser]);

    const savedSnapshot = useMemo(function () {
        return buildPersonalForm(profileUser);
    }, [profileUser]);

    const isDirty = useMemo(function () {
        if (photoData || photoBusy) {
            return true;
        }
        return Object.keys(savedSnapshot).some(function (key) {
            return form[key] !== savedSnapshot[key];
        });
    }, [form, savedSnapshot, photoData, photoBusy]);

    const previewPerson = useMemo(function () {
        const base = profileUser || user || {};
        let displayName = readUserString(base, 'name');
        if (form.name.trim()) {
            displayName = form.name.trim();
        }
        return Object.assign({}, base, {
            name: displayName,
            avatar: form.avatar,
        });
    }, [profileUser, user, form.name, form.avatar]);

    function clearErrorsForKeys(keys) {
        setErrors(function (prev) {
            const hasAny = keys.some(function (key) { return Boolean(prev[key]); });
            if (!hasAny) {
                return prev;
            }
            const next = Object.assign({}, prev);
            for (const key of keys) {
                delete next[key];
            }
            return next;
        });
    }

    function clearPhotoDraft() {
        photoWorkToken.current += 1;
        setPhotoBusy(false);
        setPhotoData('');
        setPhotoFile(null);
        setPhotoCropState({ crop: DEFAULT_PHOTO_CROP, rotation: 0 });
        setShowPhotoEditor(false);
        if (photoInputRef.current) {
            photoInputRef.current.value = '';
        }
    }

    function handleAvatarSelect(value) {
        clearPhotoDraft();
        setForm(function (prev) {
            return Object.assign({}, prev, { avatar: value });
        });
        clearErrorsForKeys(['avatar', 'photoData']);
        setFormError('');
    }

    async function handlePhotoFileChange(event) {
        const file = event.target.files && event.target.files[0];
        if (!file) {
            return;
        }
        event.target.value = '';
        const token = ++photoWorkToken.current;
        setPhotoData('');
        setPhotoFile(null);
        setPhotoCropState({ crop: DEFAULT_PHOTO_CROP, rotation: 0 });
        setPhotoBusy(true);
        setFormError('');
        clearErrorsForKeys(['photoData']);

        let session = null;
        try {
            session = await PhotoCropSession.fromFile(file);
            if (token !== photoWorkToken.current) {
                return;
            }
            const dataUrl = session.exportDataUrl();
            setPhotoFile(file);
            setPhotoData(dataUrl);
            setShowPhotoEditor(true);
        } catch (error) {
            if (token === photoWorkToken.current) {
                setErrors(function (prev) {
                    return Object.assign({}, prev, { photoData: error.message });
                });
            }
        } finally {
            if (session) {
                session.dispose();
            }
            if (token === photoWorkToken.current) {
                setPhotoBusy(false);
            }
        }
    }

    function handleCropApply({ dataUrl, crop, rotation }) {
        setPhotoData(dataUrl);
        setPhotoCropState({ crop: crop, rotation: rotation });
        setShowPhotoEditor(false);
        clearErrorsForKeys(['photoData']);
    }

    function handleChange(event) {
        const { name, value, checked, type } = event.target;
        let nextValue = value;
        if (type === 'checkbox') {
            nextValue = checked;
        }
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: nextValue });
        });
        clearErrorsForKeys([name]);
        setFormError('');
    }

    function handleReset() {
        clearPhotoDraft();
        setForm(buildPersonalForm(profileUser));
        setErrors({});
        setFormError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (saving || photoBusy) {
            return;
        }
        const nextErrors = validatePersonalForm(form);
        if (Object.keys(nextErrors).length) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(nextErrors);
            setFormError('');
            return;
        }

        setSaving(true);
        setFormError('');
        try {
            const res = await updateProfile(buildPersonalPayload(form, isStudent, photoData));
            if (!res.ok) {
                if (res.fieldErrors && Object.keys(res.fieldErrors).length) {
                    setSubmitAttempt(function (count) { return count + 1; });
                    setErrors(normalizeFieldErrors(res.fieldErrors));
                    return;
                }
                setFormError(res.error || 'Unable to save profile details.');
                return;
            }
            setForm(buildPersonalForm(res.user));
            clearPhotoDraft();
            setErrors({});
            onProfileSaved(res.user);
            setFeedback('Profile saved.');
        } finally {
            setSaving(false);
        }
    }

    const copy = getPersonalCopy(isStudent, saving, isDirty);

    return (
        <section
            id="profile-panel-personal"
            role="tabpanel"
            aria-labelledby="profile-tab-personal"
            className="card profile-panel"
        >
            <form onSubmit={handleSubmit} noValidate>
                <div className="profile-section-head">
                    <div>
                        <h2>{copy.headingText}</h2>
                        <p className="muted small">{copy.subtitleText}</p>
                    </div>
                </div>

                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                {formError && <div className="form-error" role="alert">{formError}</div>}

                <div className="setup-grid">
                    <Field
                        label="Display name"
                        name="name"
                        value={form.name}
                        onChange={handleChange}
                        maxLength={100}
                        error={errors.name}
                        required
                    />
                    <Field
                        label="Pronouns (optional)"
                        name="pronouns"
                        value={form.pronouns}
                        onChange={handleChange}
                        placeholder="e.g., she/her, he/him, they/them"
                        maxLength={40}
                        error={errors.pronouns}
                    />
                    <AvatarPickerField
                        choices={avatarChoices}
                        selectedAvatar={form.avatar}
                        previewPerson={previewPerson}
                        error={errors.avatar}
                        onSelect={handleAvatarSelect}
                    />
                    <PersonalPhotoControls
                        isStudent={isStudent}
                        photoInputRef={photoInputRef}
                        photoBusy={photoBusy}
                        saving={saving}
                        photoData={photoData}
                        avatar={form.avatar}
                        photoError={errors.photoData}
                        onFileChange={handlePhotoFileChange}
                        onOpenEditor={function () { setShowPhotoEditor(true); }}
                        onRemovePhoto={function () { handleAvatarSelect('Initials'); }}
                    />
                </div>

                {!isStudent && (
                    <FacultyDirectoryFields
                        form={form}
                        errors={errors}
                        onChange={handleChange}
                    />
                )}

                <PersonalFormFooter
                    saving={saving}
                    photoBusy={photoBusy}
                    isDirty={isDirty}
                    copy={copy}
                    onReset={handleReset}
                />
            </form>

            <ProfilePhotoModal
                isOpen={showPhotoEditor}
                file={photoFile}
                initialCrop={photoCropState.crop}
                initialRotation={photoCropState.rotation}
                onApply={handleCropApply}
                onClose={function () { setShowPhotoEditor(false); }}
            />
        </section>
    );
}
