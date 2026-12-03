import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppointmentData, useAuthState, useFeedback } from '../hooks/useApp.js';
import { getJson } from '../utils/api.js';
import { findClassScheduleConflict as findSlotClassConflict } from '../utils/enrollment.js';
import { departments } from '../utils/presentation.js';
import { normalizeFieldErrors, utf8ByteLength } from '../utils/validation.js';
import Avatar from '../components/Avatar.jsx';
import Field from '../components/Field.jsx';
import FormErrorSummary from '../components/FormErrorSummary.jsx';
import PageHead from '../components/PageHead.jsx';
import StatusState from '../components/StatusState.jsx';
import ClassScheduleEditor from '../components/ClassScheduleEditor.jsx';
import CourseSectionSelector from '../components/CourseSectionSelector.jsx';
import {
    AVATAR_PRESETS,
    CAMPUSES,
    CURRENT_TERM,
    YEAR_LEVELS,
    courseSectionToClassEntry,
    validateClassRows,
} from '../../../shared/classSchedulePolicy.mjs';

const VALID_TABS = ['personal', 'academic', 'account'];

function buildPersonalForm(user) {
    return {
        name: user?.name || '',
        pronouns: user?.pronouns || '',
        avatar: user?.avatar || 'Initials',
        office: user?.office === 'To be announced' ? '' : (user?.office || ''),
        bio: user?.bio || '',
        specialties: Array.isArray(user?.specialties) ? user.specialties.join(', ') : '',
        education: user?.education || '',
        motto: user?.motto || '',
        consultationStyle: user?.consultationStyle || '',
        consultationTip: user?.consultationTip || '',
        offersGeneralConsultations: user?.offersGeneralConsultations === true,
    };
}

function buildAcademicForm(user, courseSections) {
    const classes = (courseSections || []).map(courseSectionToClassEntry).filter(Boolean);
    const sectionIds = (courseSections || []).map(function (sec) { return sec.id; }).filter(Boolean);
    return {
        program: user?.program && user.program !== 'Undeclared' ? user.program : '',
        yearLevel: user?.yearLevel || '',
        department: user?.department || departments[0],
        campus: user?.campus || CAMPUSES[0],
        classes: classes,
        sectionIds: sectionIds,
    };
}

function serializeClassesForCompare(classes) {
    return (classes || []).map(function (entry) {
        return [
            entry.courseCode || '',
            entry.section || '',
            entry.meetingDays || '',
            entry.startTime || '',
            entry.endTime || '',
            entry.mode || '',
            entry.campus || '',
            entry.room || '',
        ].join('|');
    });
}

function areStringArraysEqual(a, b) {
    if (a.length !== b.length) return false;
    return a.every(function (val, idx) { return val === b[idx]; });
}

export default function ProfilePage() {
    const { user, fetchProfile, updateProfile, updateAcademic, changePassword } = useAuthState();
    const { appointments, slots } = useAppointmentData();
    const { setFeedback } = useFeedback();
    const [searchParams, setSearchParams] = useSearchParams();

    const requestedTab = searchParams.get('tab');
    const activeTab = VALID_TABS.includes(requestedTab) ? requestedTab : 'personal';

    const [profileUser, setProfileUser] = useState(user);
    const [savedCourseSections, setSavedCourseSections] = useState([]);
    const [loadingProfile, setLoadingProfile] = useState(true);
    const [loadError, setLoadError] = useState('');
    const tabRefs = useRef({});

    const [personalForm, setPersonalForm] = useState(function () { return buildPersonalForm(user); });
    const [personalErrors, setPersonalErrors] = useState({});
    const [personalError, setPersonalError] = useState('');
    const [personalAttempt, setPersonalAttempt] = useState(0);
    const [savingPersonal, setSavingPersonal] = useState(false);

    const [academicForm, setAcademicForm] = useState(function () { return buildAcademicForm(user, []); });
    const [academicErrors, setAcademicErrors] = useState({});
    const [academicError, setAcademicError] = useState('');
    const [academicAttempt, setAcademicAttempt] = useState(0);
    const [hasPendingClassDraft, setHasPendingClassDraft] = useState(false);
    const [savingAcademic, setSavingAcademic] = useState(false);
    const [academicResetKey, setAcademicResetKey] = useState(0);

    const [showPasswordForm, setShowPasswordForm] = useState(false);
    const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    const [passwordErrors, setPasswordErrors] = useState({});
    const [passwordError, setPasswordError] = useState('');
    const [passwordAttempt, setPasswordAttempt] = useState(0);
    const [savingPassword, setSavingPassword] = useState(false);

    const loadProfile = useCallback(async function () {
        setLoadingProfile(true);
        setLoadError('');
        const res = await fetchProfile();
        if (!res.ok) {
            setLoadError(res.error || 'Unable to load your profile.');
            setLoadingProfile(false);
            return;
        }
        const sections = Array.isArray(res.courseSections) ? res.courseSections : [];
        setProfileUser(res.user);
        setSavedCourseSections(sections);
        setPersonalForm(buildPersonalForm(res.user));
        setAcademicForm(buildAcademicForm(res.user, sections));
        setLoadingProfile(false);
    }, [fetchProfile]);

    useEffect(function () {
        loadProfile();
    }, [loadProfile]);

    const role = (profileUser && profileUser.role) || (user && user.role) || 'student';
    const isStudent = role === 'student';

    const avatarChoices = useMemo(function () {
        const currentPhoto = profileUser && typeof profileUser.avatar === 'string' && profileUser.avatar.startsWith('/avatars/')
            ? [{ value: profileUser.avatar, label: 'Current photo' }]
            : [];
        const presets = AVATAR_PRESETS.map(function (label) {
            return { value: label, label: label };
        });
        return currentPhoto.concat(presets);
    }, [profileUser]);

    const previewPerson = useMemo(function () {
        return Object.assign({}, profileUser || user || {}, {
            name: activeTab === 'personal' && personalForm.name.trim() ? personalForm.name.trim() : (profileUser?.name || user?.name || ''),
            avatar: activeTab === 'personal' ? personalForm.avatar : (profileUser?.avatar || user?.avatar || ''),
        });
    }, [profileUser, user, activeTab, personalForm.name, personalForm.avatar]);

    const savedPersonalSnapshot = useMemo(function () {
        return buildPersonalForm(profileUser);
    }, [profileUser]);

    const isPersonalDirty = useMemo(function () {
        return Object.keys(savedPersonalSnapshot).some(function (key) {
            return personalForm[key] !== savedPersonalSnapshot[key];
        });
    }, [personalForm, savedPersonalSnapshot]);

    const savedAcademicSnapshot = useMemo(function () {
        return buildAcademicForm(profileUser, savedCourseSections);
    }, [profileUser, savedCourseSections]);

    const isAcademicDirty = useMemo(function () {
        if (isStudent) {
            if (academicForm.program !== savedAcademicSnapshot.program) return true;
            if (academicForm.yearLevel !== savedAcademicSnapshot.yearLevel) return true;
            return !areStringArraysEqual(
                academicForm.sectionIds.slice().sort(),
                savedAcademicSnapshot.sectionIds.slice().sort()
            );
        }
        if (academicForm.department !== savedAcademicSnapshot.department) return true;
        if (academicForm.campus !== savedAcademicSnapshot.campus) return true;
        return !areStringArraysEqual(
            serializeClassesForCompare(academicForm.classes),
            serializeClassesForCompare(savedAcademicSnapshot.classes)
        );
    }, [academicForm, savedAcademicSnapshot, isStudent]);

    function selectTab(tab) {
        setSearchParams(tab === 'personal' ? {} : { tab: tab }, { replace: true });
        setPersonalError('');
        setAcademicError('');
        setPasswordError('');
        setHasPendingClassDraft(false);
    }

    function handleTabKeyDown(event, index) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') {
            return;
        }
        event.preventDefault();
        let nextIndex = index;
        if (event.key === 'ArrowRight') {
            nextIndex = (index + 1) % VALID_TABS.length;
        } else if (event.key === 'ArrowLeft') {
            nextIndex = (index - 1 + VALID_TABS.length) % VALID_TABS.length;
        } else if (event.key === 'Home') {
            nextIndex = 0;
        } else if (event.key === 'End') {
            nextIndex = VALID_TABS.length - 1;
        }
        const nextTab = VALID_TABS[nextIndex];
        selectTab(nextTab);
        const target = tabRefs.current[nextTab];
        if (target) target.focus();
    }

    function handleAvatarSelect(value) {
        setPersonalForm(function (prev) {
            return Object.assign({}, prev, { avatar: value });
        });
        setPersonalErrors(function (prev) {
            if (!prev.avatar) return prev;
            const next = Object.assign({}, prev);
            delete next.avatar;
            return next;
        });
        setPersonalError('');
    }

    function handleResetPersonal() {
        setPersonalForm(buildPersonalForm(profileUser));
        setPersonalErrors({});
        setPersonalError('');
    }

    function handleResetAcademic() {
        setAcademicForm(buildAcademicForm(profileUser, savedCourseSections));
        setAcademicErrors({});
        setAcademicError('');
        setHasPendingClassDraft(false);
        setAcademicResetKey(function (count) { return count + 1; });
    }

    function handlePersonalChange(event) {
        const { name, value, checked, type } = event.target;
        setPersonalForm(function (prev) {
            return Object.assign({}, prev, { [name]: type === 'checkbox' ? checked : value });
        });
        setPersonalErrors(function (prev) {
            if (!prev[name]) return prev;
            const next = Object.assign({}, prev);
            delete next[name];
            return next;
        });
        setPersonalError('');
    }

    async function handlePersonalSubmit(event) {
        event.preventDefault();
        if (savingPersonal) return;

        const nextErrors = {};
        if (personalForm.name.trim().length < 2) {
            nextErrors.name = 'Enter a display name with at least 2 characters.';
        } else if (personalForm.name.trim().length > 100) {
            nextErrors.name = 'Display name must be 100 characters or fewer.';
        }
        if (personalForm.pronouns.trim().length > 40) {
            nextErrors.pronouns = 'Pronouns must be 40 characters or fewer.';
        }

        if (Object.keys(nextErrors).length) {
            setPersonalAttempt(function (count) { return count + 1; });
            setPersonalErrors(nextErrors);
            setPersonalError('');
            return;
        }

        const payload = isStudent
            ? {
                name: personalForm.name.trim(),
                pronouns: personalForm.pronouns.trim(),
                avatar: personalForm.avatar,
            }
            : {
                name: personalForm.name.trim(),
                pronouns: personalForm.pronouns.trim(),
                avatar: personalForm.avatar,
                office: personalForm.office.trim(),
                bio: personalForm.bio.trim(),
                specialties: personalForm.specialties.split(',').map(function (item) { return item.trim(); }).filter(Boolean),
                education: personalForm.education.trim(),
                motto: personalForm.motto.trim(),
                consultationStyle: personalForm.consultationStyle.trim(),
                consultationTip: personalForm.consultationTip.trim(),
                offersGeneralConsultations: personalForm.offersGeneralConsultations,
            };

        setSavingPersonal(true);
        setPersonalError('');
        try {
            const res = await updateProfile(payload);
            if (!res.ok) {
                if (res.fieldErrors && Object.keys(res.fieldErrors).length) {
                    setPersonalAttempt(function (count) { return count + 1; });
                    setPersonalErrors(normalizeFieldErrors(res.fieldErrors));
                    return;
                }
                setPersonalError(res.error || 'Unable to save profile details.');
                return;
            }
            setProfileUser(res.user);
            setPersonalForm(buildPersonalForm(res.user));
            setPersonalErrors({});
            setFeedback('Profile saved.');
        } finally {
            setSavingPersonal(false);
        }
    }

    function handleAcademicFieldChange(event) {
        const { name, value } = event.target;
        setAcademicForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setAcademicErrors(function (prev) {
            if (!prev[name]) return prev;
            const next = Object.assign({}, prev);
            delete next[name];
            return next;
        });
        setAcademicError('');
    }

    function handleClassesChange(nextClasses) {
        setAcademicForm(function (prev) {
            return Object.assign({}, prev, { classes: nextClasses });
        });
        setAcademicErrors(function (prev) {
            if (!prev.classes) return prev;
            const next = Object.assign({}, prev);
            delete next.classes;
            return next;
        });
        setAcademicError('');
    }

    const [catalog, setCatalog] = useState([]);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState('');
    const [academicWarnings, setAcademicWarnings] = useState(null);

    const reloadCatalog = useCallback(function () {
        if (!isStudent) return;
        setCatalogLoading(true);
        setCatalogError('');
        getJson('/course-sections')
            .then(function (data) {
                setCatalog(Array.isArray(data?.courseSections) ? data.courseSections : []);
            })
            .catch(function (err) {
                setCatalogError(err?.message || 'Unable to load course sections.');
            })
            .finally(function () {
                setCatalogLoading(false);
            });
    }, [isStudent]);

    useEffect(function () {
        reloadCatalog();
    }, [reloadCatalog]);

    function handleSectionIdsChange(sectionIds) {
        setAcademicForm(function (prev) {
            return Object.assign({}, prev, { sectionIds: sectionIds });
        });
        setAcademicErrors(function (prev) {
            if (!prev.sectionIds) return prev;
            const next = Object.assign({}, prev);
            delete next.sectionIds;
            return next;
        });
        setAcademicError('');
    }

    function handleRemoveUnassigned(sectionId) {
        setAcademicForm(function (prev) {
            return Object.assign({}, prev, {
                sectionIds: prev.sectionIds.filter(function (id) { return id !== sectionId; }),
            });
        });
        setAcademicError('');
    }

    async function handleAcademicSubmit(event) {
        event.preventDefault();
        if (savingAcademic) return;

        if (!isStudent && hasPendingClassDraft) {
            setAcademicError('Click Add or Save on your in-progress class entry before saving academic details.');
            return;
        }

        if (!isStudent) {
            const scheduleError = validateClassRows(academicForm.classes);
            if (scheduleError) {
                setAcademicError(scheduleError);
                return;
            }
        }

        const nextErrors = {};
        if (isStudent) {
            if (academicForm.program.trim().length > 120) {
                nextErrors.program = 'Program must be 120 characters or fewer.';
            }
            if (academicForm.yearLevel && !YEAR_LEVELS.includes(academicForm.yearLevel)) {
                nextErrors.yearLevel = 'Choose a valid year level.';
            }
        } else {
            if (!departments.includes(academicForm.department)) {
                nextErrors.department = 'Choose a department.';
            }
            if (!CAMPUSES.includes(academicForm.campus)) {
                nextErrors.campus = 'Choose Manila or Laguna.';
            }
        }

        if (Object.keys(nextErrors).length) {
            setAcademicAttempt(function (count) { return count + 1; });
            setAcademicErrors(nextErrors);
            setAcademicError('');
            return;
        }

        const serializedClasses = academicForm.classes.map(function (entry) {
            return {
                courseCode: entry.courseCode,
                section: entry.section,
                meetingDays: entry.meetingDays,
                startTime: entry.startTime,
                endTime: entry.endTime,
                mode: entry.mode,
                campus: entry.campus,
                room: entry.room,
            };
        });
        const payload = isStudent
            ? {
                program: academicForm.program.trim(),
                yearLevel: academicForm.yearLevel,
                sectionIds: academicForm.sectionIds,
            }
            : {
                department: academicForm.department,
                campus: academicForm.campus,
                classes: serializedClasses,
            };

        setSavingAcademic(true);
        setAcademicError('');
        try {
            const res = await updateAcademic(payload);
            if (!res.ok) {
                if (res.code === 'section_unavailable' || res.code === 'section_unassigned') {
                    reloadCatalog();
                }
                if (res.fieldErrors && Object.keys(res.fieldErrors).length) {
                    setAcademicAttempt(function (count) { return count + 1; });
                    setAcademicErrors(normalizeFieldErrors(res.fieldErrors));
                }
                setAcademicError(res.error || 'Unable to save academic details.');
                return;
            }
            const sections = Array.isArray(res.courseSections) ? res.courseSections : savedCourseSections;
            setProfileUser(res.user);
            setSavedCourseSections(sections);
            setAcademicForm(buildAcademicForm(res.user, sections));
            setAcademicErrors({});
            setAcademicWarnings(res.warnings || null);
            setFeedback('Academic details saved.');
        } finally {
            setSavingAcademic(false);
        }
    }

    function handlePasswordFieldChange(event) {
        const { name, value } = event.target;
        setPasswordForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setPasswordErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next[name];
            if (name === 'newPassword' || name === 'confirmPassword') delete next.confirmPassword;
            return next;
        });
        setPasswordError('');
    }

    function handleCancelPasswordChange() {
        setShowPasswordForm(false);
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        setPasswordErrors({});
        setPasswordError('');
    }

    async function handlePasswordSubmit(event) {
        event.preventDefault();
        if (savingPassword) return;

        const nextErrors = {};
        if (!passwordForm.currentPassword) {
            nextErrors.currentPassword = 'Enter your current password.';
        }
        if (!passwordForm.newPassword) {
            nextErrors.newPassword = 'Enter a new password.';
        } else if (passwordForm.newPassword.length < 8) {
            nextErrors.newPassword = 'Use at least 8 characters for your new password.';
        } else if (utf8ByteLength(passwordForm.newPassword) > 72) {
            nextErrors.newPassword = 'New password is too long. Use a shorter password.';
        } else if (passwordForm.newPassword === passwordForm.currentPassword) {
            nextErrors.newPassword = 'Choose a new password different from your current password.';
        }
        if (!passwordForm.confirmPassword) {
            nextErrors.confirmPassword = 'Confirm your new password.';
        } else if (passwordForm.confirmPassword !== passwordForm.newPassword) {
            nextErrors.confirmPassword = 'Passwords must match.';
        }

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
                    setPasswordErrors(normalizeFieldErrors(res.fieldErrors));
                } else {
                    setPasswordError(res.error || 'Unable to update password.');
                }
                return;
            }
            handleCancelPasswordChange();
            setFeedback('Password updated.');
        } finally {
            setSavingPassword(false);
        }
    }

    if (loadingProfile) {
        return (
            <div className="profile-shell">
                <PageHead title="My profile" subtitle="Manage your details, classes, and account security." />
                <StatusState tone="loading" title="Loading your profile" description="Fetching your saved account and class records." />
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="profile-shell">
                <PageHead title="My profile" subtitle="Manage your details, classes, and account security." />
                <StatusState
                    tone="error"
                    title="Unable to load your profile"
                    description={loadError}
                    actions={<button type="button" className="btn primary" onClick={loadProfile}>Retry</button>}
                />
            </div>
        );
    }

    const totalClassCount = isStudent ? academicForm.sectionIds.length : academicForm.classes.length;
    const unassignedSections = useMemo(function () {
        if (!isStudent) return [];
        const selectedSet = new Set(academicForm.sectionIds);
        return (savedCourseSections || []).filter(function (sec) {
            return !sec.facultyId && selectedSet.has(sec.id);
        });
    }, [isStudent, savedCourseSections, academicForm.sectionIds]);

    const liveWarnings = useMemo(function () {
        if (!isStudent) {
            return { droppedWithBookings: [], overlappingAppointments: [] };
        }
        const selectedSet = new Set(academicForm.sectionIds);
        const activeAppts = (appointments || []).filter(function (appt) {
            return appt.status === 'pending' || appt.status === 'confirmed';
        });
        const droppedWithBookings = [];
        for (const sec of savedCourseSections || []) {
            if (selectedSet.has(sec.id)) continue;
            const matching = activeAppts.filter(function (appt) {
                return appt.type === 'course-specific' && (
                    appt.sectionId === sec.id ||
                    String(appt.courseCode || '').toUpperCase() === String(sec.courseCode || '').toUpperCase()
                );
            });
            if (matching.length > 0) {
                droppedWithBookings.push({
                    sectionId: sec.id,
                    courseCode: sec.courseCode,
                    section: sec.section,
                    appointmentCount: matching.length,
                });
            }
        }
        const selectedSections = catalog
            .filter(function (sec) { return selectedSet.has(sec.id); })
            .concat(unassignedSections);
        const slotMap = new Map((slots || []).map(function (s) { return [s.id, s]; }));
        const overlappingAppointments = [];
        for (const appt of activeAppts) {
            const slot = slotMap.get(appt.slotId) || { date: appt.date, start: appt.start, end: appt.end };
            const conflict = findSlotClassConflict(slot, selectedSections);
            if (conflict) {
                overlappingAppointments.push({
                    sectionId: conflict.id,
                    courseCode: conflict.courseCode,
                    section: conflict.section,
                    appointmentId: appt.id,
                    date: slot.date,
                    start: slot.start,
                    end: slot.end,
                });
            }
        }
        return { droppedWithBookings: droppedWithBookings, overlappingAppointments: overlappingAppointments };
    }, [isStudent, academicForm.sectionIds, savedCourseSections, appointments, slots, catalog, unassignedSections]);
    const displayPronouns = (activeTab === 'personal' ? personalForm.pronouns : (profileUser?.pronouns || '')).trim();
    const affiliation = isStudent
        ? (academicForm.program.trim() || (profileUser?.program && profileUser.program !== 'Undeclared' ? profileUser.program : ''))
        : (academicForm.department || profileUser?.department || '');
    const headerIdentity = displayPronouns ? `${previewPerson.name} (${displayPronouns})` : previewPerson.name;
    const headerSubtitle = [
        headerIdentity,
        isStudent ? 'Student' : 'Faculty',
        affiliation,
    ].filter(Boolean).join(' · ');

    const tabs = [
        { id: 'personal', label: isStudent ? 'Personal details' : 'Directory profile' },
        { id: 'academic', label: isStudent ? 'Enrollment' : 'Teaching load', count: totalClassCount },
        { id: 'account', label: 'Account' },
    ];

    return (
        <div className="profile-shell">
            <div className="profile-header-bar">
                <Avatar person={previewPerson} size="lg" />
                <div>
                    <PageHead
                        title="My profile"
                        subtitle={headerSubtitle}
                    />
                </div>
            </div>

            <div className="profile-tabs" role="tablist" aria-label="Profile sections">
                {tabs.map(function (tab, index) {
                    const selected = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            ref={function (el) { tabRefs.current[tab.id] = el; }}
                            type="button"
                            role="tab"
                            id={`profile-tab-${tab.id}`}
                            aria-selected={selected}
                            aria-controls={`profile-panel-${tab.id}`}
                            tabIndex={selected ? 0 : -1}
                            className={`profile-tab${selected ? ' active' : ''}`}
                            onClick={function () { selectTab(tab.id); }}
                            onKeyDown={function (event) { handleTabKeyDown(event, index); }}
                        >
                            <span>{tab.label}</span>
                            {typeof tab.count === 'number' && (
                                <span className="profile-tab-count">{tab.count}</span>
                            )}
                        </button>
                    );
                })}
            </div>

            {activeTab === 'personal' && (
                <section
                    id="profile-panel-personal"
                    role="tabpanel"
                    aria-labelledby="profile-tab-personal"
                    className="card profile-panel"
                >
                    <form onSubmit={handlePersonalSubmit} noValidate>
                        <div className="profile-section-head">
                            <div>
                                <h2>{isStudent ? 'Personal details' : 'Directory profile'}</h2>
                                <p className="muted small">
                                    {isStudent
                                        ? 'How your name and avatar appear across FacultyConnect.'
                                        : 'These details appear on your public faculty directory profile.'}
                                </p>
                            </div>
                        </div>

                        <FormErrorSummary errors={personalErrors} submitAttempt={personalAttempt} />
                        {personalError && <div className="form-error" role="alert">{personalError}</div>}

                        <div className="setup-grid">
                            <Field
                                label="Display name"
                                name="name"
                                value={personalForm.name}
                                onChange={handlePersonalChange}
                                maxLength={100}
                                error={personalErrors.name}
                                required
                            />
                            <Field
                                label="Pronouns (optional)"
                                name="pronouns"
                                value={personalForm.pronouns}
                                onChange={handlePersonalChange}
                                placeholder="e.g., she/her, he/him, they/them"
                                maxLength={40}
                                error={personalErrors.pronouns}
                            />

                            <fieldset className="avatar-picker-fieldset class-field-wide">
                                <legend className="field-label">Avatar style</legend>
                                <div className="avatar-picker-grid" role="radiogroup" aria-label="Avatar style">
                                    {avatarChoices.map(function (choice) {
                                        const selected = personalForm.avatar === choice.value;
                                        return (
                                            <button
                                                key={choice.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={selected}
                                                className={`avatar-picker-option${selected ? ' selected' : ''}`}
                                                onClick={function () { handleAvatarSelect(choice.value); }}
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
                                {personalErrors.avatar && (
                                    <span className="field-error" role="alert">{personalErrors.avatar}</span>
                                )}
                            </fieldset>
                        </div>

                        {!isStudent && (
                            <>
                                <div className="profile-section-divider">
                                    <h3>Directory &amp; consultation details</h3>
                                </div>
                                <div className="setup-grid">
                                    <Field
                                        label="Office or usual meeting location"
                                        name="office"
                                        value={personalForm.office}
                                        onChange={handlePersonalChange}
                                        placeholder="e.g., GK302A"
                                        maxLength={120}
                                        error={personalErrors.office}
                                    />
                                    <Field
                                        label="Specialties (comma-separated)"
                                        name="specialties"
                                        value={personalForm.specialties}
                                        onChange={handlePersonalChange}
                                        placeholder="e.g., Algorithms, Software Design"
                                        maxLength={240}
                                        error={personalErrors.specialties}
                                    />
                                    <Field
                                        className="class-field-wide"
                                        label="Bio"
                                        as="textarea"
                                        name="bio"
                                        value={personalForm.bio}
                                        onChange={handlePersonalChange}
                                        placeholder="Share your background and what you teach."
                                        maxLength={600}
                                        error={personalErrors.bio}
                                    />
                                    <Field
                                        label="Education"
                                        name="education"
                                        value={personalForm.education}
                                        onChange={handlePersonalChange}
                                        placeholder="e.g., M.S. Computer Science, DLSU"
                                        maxLength={240}
                                        error={personalErrors.education}
                                    />
                                    <Field
                                        label="Motto"
                                        name="motto"
                                        value={personalForm.motto}
                                        onChange={handlePersonalChange}
                                        maxLength={200}
                                        error={personalErrors.motto}
                                    />
                                    <Field
                                        className="class-field-wide"
                                        label="Consultation style"
                                        name="consultationStyle"
                                        value={personalForm.consultationStyle}
                                        onChange={handlePersonalChange}
                                        maxLength={240}
                                        error={personalErrors.consultationStyle}
                                    />
                                    <Field
                                        className="class-field-wide"
                                        label="Consultation tip"
                                        as="textarea"
                                        name="consultationTip"
                                        value={personalForm.consultationTip}
                                        onChange={handlePersonalChange}
                                        placeholder="Tell students how to prepare before meeting."
                                        maxLength={400}
                                        error={personalErrors.consultationTip}
                                    />
                                    <div className="class-field-wide">
                                        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
                                            <input
                                                type="checkbox"
                                                name="offersGeneralConsultations"
                                                checked={personalForm.offersGeneralConsultations}
                                                onChange={handlePersonalChange}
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
                        )}

                        <div className="profile-form-footer">
                            <div className="profile-form-actions">
                                <button
                                    type="submit"
                                    className="btn primary"
                                    disabled={savingPersonal || !isPersonalDirty}
                                >
                                    {savingPersonal ? 'Saving…' : 'Save profile'}
                                </button>
                                {isPersonalDirty && (
                                    <button
                                        type="button"
                                        className="btn"
                                        disabled={savingPersonal}
                                        onClick={handleResetPersonal}
                                    >
                                        Reset
                                    </button>
                                )}
                            </div>
                            <span className={`profile-dirty-status${isPersonalDirty ? ' is-dirty' : ''}`}>
                                {isPersonalDirty ? 'Unsaved changes' : 'All changes saved'}
                            </span>
                        </div>
                    </form>
                </section>
            )}

            {activeTab === 'academic' && (
                <section
                    id="profile-panel-academic"
                    role="tabpanel"
                    aria-labelledby="profile-tab-academic"
                    className="card profile-panel"
                >
                    <form className="setup-stack" onSubmit={handleAcademicSubmit} noValidate>
                        <div className="profile-section-head">
                            <div>
                                <div className="profile-section-title-row">
                                    <h2>{isStudent ? 'Academic enrollment' : 'Teaching load'}</h2>
                                    <span className="profile-term-badge">
                                        {profileUser?.enrolledTerm || CURRENT_TERM}
                                    </span>
                                </div>
                                <p className="muted small">
                                    {isStudent
                                        ? 'Classes saved here link to matching term course sections for faculty search and schedule conflict checks.'
                                        : 'Classes saved here appear as your teaching load for this term and match students enrolled in those sections.'}
                                </p>
                            </div>
                        </div>

                        <FormErrorSummary errors={academicErrors} submitAttempt={academicAttempt} />
                        {academicError && <div className="form-error" role="alert">{academicError}</div>}

                        {isStudent ? (
                            <div className="setup-grid">
                                <Field
                                    label="Program"
                                    name="program"
                                    value={academicForm.program}
                                    onChange={handleAcademicFieldChange}
                                    placeholder="e.g., BS Computer Science"
                                    maxLength={120}
                                    error={academicErrors.program}
                                />
                                <Field
                                    label="Year level"
                                    as="select"
                                    name="yearLevel"
                                    value={academicForm.yearLevel}
                                    onChange={handleAcademicFieldChange}
                                    error={academicErrors.yearLevel}
                                >
                                    <option value="">Choose later</option>
                                    {YEAR_LEVELS.map(function (level) {
                                        return <option key={level} value={level}>{level}</option>;
                                    })}
                                </Field>
                            </div>
                        ) : (
                            <div className="setup-grid">
                                <Field
                                    label="Department"
                                    as="select"
                                    name="department"
                                    value={academicForm.department}
                                    onChange={handleAcademicFieldChange}
                                    error={academicErrors.department}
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
                                    value={academicForm.campus}
                                    onChange={handleAcademicFieldChange}
                                    error={academicErrors.campus}
                                    required
                                >
                                    {CAMPUSES.map(function (campus) {
                                        return <option key={campus} value={campus}>{campus}</option>;
                                    })}
                                </Field>
                            </div>
                        )}

                        <hr className="divider" />

                        {isStudent ? (
                            <>
                                <CourseSectionSelector
                                    selectedIds={academicForm.sectionIds}
                                    onChange={handleSectionIdsChange}
                                    unassignedSections={unassignedSections}
                                    onRemoveUnassigned={handleRemoveUnassigned}
                                    catalog={catalog}
                                    catalogLoading={catalogLoading}
                                    catalogError={catalogError}
                                    onRetryCatalog={reloadCatalog}
                                    disabled={savingAcademic}
                                    error={academicErrors.sectionIds}
                                />
                                {(liveWarnings.droppedWithBookings.length > 0 || liveWarnings.overlappingAppointments.length > 0) && (
                                    <div className="academic-warning-box" role="status">
                                        <strong>Heads up about your existing consultations</strong>
                                        <ul>
                                            {liveWarnings.droppedWithBookings.map(function (item) {
                                                return (
                                                    <li key={`drop-${item.sectionId}`}>
                                                        Dropping {item.courseCode} · {item.section} leaves {item.appointmentCount} active course-specific {item.appointmentCount === 1 ? 'consultation' : 'consultations'} in place.
                                                    </li>
                                                );
                                            })}
                                            {liveWarnings.overlappingAppointments.map(function (item) {
                                                return (
                                                    <li key={`overlap-${item.appointmentId}-${item.sectionId}`}>
                                                        {item.courseCode} · {item.section} overlaps your {item.date} ({item.start}–{item.end}) consultation.
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </div>
                                )}
                                {academicWarnings && (academicWarnings.droppedWithBookings?.length > 0 || academicWarnings.overlappingAppointments?.length > 0) && (
                                    <div className="academic-warning-box" role="status">
                                        <strong>Saved with active consultation notices</strong>
                                        <ul>
                                            {(academicWarnings.droppedWithBookings || []).map(function (item) {
                                                return (
                                                    <li key={`saved-drop-${item.sectionId}`}>
                                                        {item.courseCode} · {item.section} was dropped while {item.appointmentCount} active {item.appointmentCount === 1 ? 'consultation remains' : 'consultations remain'} scheduled.
                                                    </li>
                                                );
                                            })}
                                            {(academicWarnings.overlappingAppointments || []).map(function (item) {
                                                return (
                                                    <li key={`saved-overlap-${item.appointmentId}-${item.sectionId}`}>
                                                        {item.courseCode} · {item.section} overlaps your {item.date} ({item.start}–{item.end}) consultation.
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </div>
                                )}
                            </>
                        ) : (
                            <ClassScheduleEditor
                                key={academicResetKey}
                                role={role}
                                classes={academicForm.classes}
                                onChange={handleClassesChange}
                                onPendingDraftChange={setHasPendingClassDraft}
                                disabled={savingAcademic}
                                collapsible
                            />
                        )}

                        <div className="profile-form-footer">
                            <div className="profile-form-actions">
                                <button
                                    type="submit"
                                    className="btn primary"
                                    disabled={savingAcademic || (!isAcademicDirty && !hasPendingClassDraft)}
                                >
                                    {savingAcademic ? 'Saving…' : 'Save academic details'}
                                </button>
                                {isAcademicDirty && (
                                    <button
                                        type="button"
                                        className="btn"
                                        disabled={savingAcademic}
                                        onClick={handleResetAcademic}
                                    >
                                        Reset
                                    </button>
                                )}
                            </div>
                            <span className={`profile-dirty-status${isAcademicDirty || hasPendingClassDraft ? ' is-dirty' : ''}`}>
                                {hasPendingClassDraft
                                    ? 'Finish or cancel your class draft before saving'
                                    : (isAcademicDirty ? 'Unsaved changes' : 'All changes saved')}
                            </span>
                        </div>
                    </form>
                </section>
            )}

            {activeTab === 'account' && (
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
                                <span className="account-detail-value">{profileUser?.email || '—'}</span>
                                <span className="profile-meta-pill">Locked</span>
                            </div>
                        </div>

                        <div className="account-detail-row">
                            <div>
                                <h3>Account role</h3>
                                <p className="muted small">Determines your workspace tools and permissions.</p>
                            </div>
                            <div className="account-detail-end">
                                <span className="badge">{isStudent ? 'Student' : 'Faculty'}</span>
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
                                <form className="account-password-form" onSubmit={handlePasswordSubmit} noValidate>
                                    <FormErrorSummary errors={passwordErrors} submitAttempt={passwordAttempt} />
                                    {passwordError && <div className="form-error" role="alert">{passwordError}</div>}

                                    <div className="setup-grid">
                                        <Field
                                            className="class-field-wide"
                                            label="Current password"
                                            type="password"
                                            name="currentPassword"
                                            value={passwordForm.currentPassword}
                                            onChange={handlePasswordFieldChange}
                                            autoComplete="current-password"
                                            error={passwordErrors.currentPassword}
                                            required
                                        />
                                        <Field
                                            label="New password"
                                            type="password"
                                            name="newPassword"
                                            value={passwordForm.newPassword}
                                            onChange={handlePasswordFieldChange}
                                            autoComplete="new-password"
                                            error={passwordErrors.newPassword}
                                            required
                                        />
                                        <Field
                                            label="Confirm new password"
                                            type="password"
                                            name="confirmPassword"
                                            value={passwordForm.confirmPassword}
                                            onChange={handlePasswordFieldChange}
                                            autoComplete="new-password"
                                            error={passwordErrors.confirmPassword}
                                            required
                                        />
                                    </div>
                                    <p className="muted small account-password-hint">Use at least 8 characters.</p>

                                    <div className="btn-row">
                                        <button type="submit" className="btn primary" disabled={savingPassword}>
                                            {savingPassword ? 'Updating…' : 'Update password'}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn"
                                            disabled={savingPassword}
                                            onClick={handleCancelPasswordChange}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>
                    </div>
                </section>
            )}
        </div>
    );
}
