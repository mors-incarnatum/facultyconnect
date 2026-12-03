import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppointmentData, useAuthState, useFeedback } from '../../hooks/useApp.js';
import { loadCourseCatalog } from '../../utils/courseCatalog.js';
import { findClassScheduleConflict as findSlotClassConflict } from '../../utils/enrollment.js';
import { departments } from '../../utils/presentation.js';
import { normalizeFieldErrors } from '../../utils/validation.js';
import Field from '../Field.jsx';
import FormErrorSummary from '../FormErrorSummary.jsx';
import ClassScheduleEditor from '../ClassScheduleEditor.jsx';
import CourseSectionSelector from '../CourseSectionSelector.jsx';
import {
    CAMPUSES,
    CURRENT_TERM,
    YEAR_LEVELS,
    courseSectionToClassEntry,
    validateClassRows,
} from '../../../../shared/classSchedulePolicy.mjs';

const CLASS_COMPARE_KEYS = [
    'courseCode',
    'section',
    'meetingDays',
    'startTime',
    'endTime',
    'mode',
    'campus',
    'room',
];

function readUserField(user, key, fallback = '') {
    if (user && user[key]) {
        return user[key];
    }
    return fallback;
}

function readStudentProgram(user) {
    const program = readUserField(user, 'program');
    if (program === 'Undeclared') {
        return '';
    }
    return program;
}

function buildAcademicForm(user, courseSections) {
    const list = courseSections || [];
    return {
        program: readStudentProgram(user),
        yearLevel: readUserField(user, 'yearLevel'),
        department: readUserField(user, 'department', departments[0]),
        campus: readUserField(user, 'campus', CAMPUSES[0]),
        classes: list.map(courseSectionToClassEntry).filter(Boolean),
        sectionIds: list.map(function (sec) { return sec.id; }).filter(Boolean),
    };
}

function serializeClassesForCompare(classes) {
    return (classes || []).map(function (entry) {
        return CLASS_COMPARE_KEYS.map(function (key) {
            return entry[key] || '';
        }).join('|');
    });
}

function areStringArraysEqual(a, b) {
    if (a.length !== b.length) {
        return false;
    }
    return a.every(function (val, idx) { return val === b[idx]; });
}

function isStudentAcademicFormDirty(form, snapshot) {
    if (form.program !== snapshot.program || form.yearLevel !== snapshot.yearLevel) {
        return true;
    }
    return !areStringArraysEqual(
        form.sectionIds.slice().sort(),
        snapshot.sectionIds.slice().sort()
    );
}

function isAcademicFormDirty(form, snapshot, isStudent) {
    if (isStudent) {
        return isStudentAcademicFormDirty(form, snapshot);
    }
    if (form.department !== snapshot.department || form.campus !== snapshot.campus) {
        return true;
    }
    return !areStringArraysEqual(
        serializeClassesForCompare(form.classes),
        serializeClassesForCompare(snapshot.classes)
    );
}

function validateAcademicForm(form, isStudent) {
    const nextErrors = {};
    if (isStudent) {
        if (form.program.trim().length > 120) {
            nextErrors.program = 'Program must be 120 characters or fewer.';
        }
        if (form.yearLevel && !YEAR_LEVELS.includes(form.yearLevel)) {
            nextErrors.yearLevel = 'Choose a valid year level.';
        }
        return nextErrors;
    }
    if (!departments.includes(form.department)) {
        nextErrors.department = 'Choose a department.';
    }
    if (!CAMPUSES.includes(form.campus)) {
        nextErrors.campus = 'Choose Manila or Laguna.';
    }
    return nextErrors;
}

function getFacultyPreSubmitError(form, hasPendingClassDraft) {
    if (hasPendingClassDraft) {
        return 'Click Add or Save on your in-progress class entry before saving academic details.';
    }
    return validateClassRows(form.classes) || '';
}

function buildAcademicPayload(form, isStudent) {
    if (isStudent) {
        return {
            program: form.program.trim(),
            yearLevel: form.yearLevel,
            sectionIds: form.sectionIds,
        };
    }
    return {
        department: form.department,
        campus: form.campus,
        classes: form.classes.map(function (entry) {
            const serialized = {};
            for (const key of CLASS_COMPARE_KEYS) {
                serialized[key] = entry[key];
            }
            return serialized;
        }),
    };
}

function hasSavedCourseSections(response) {
    if (!response?.ok) {
        return false;
    }
    return Array.isArray(response.courseSections);
}

function isMatchingCourseAppointment(appt, sec) {
    if (appt.consultationType !== 'course-specific') {
        return false;
    }
    if (appt.courseSectionId) {
        return appt.courseSectionId === sec.id;
    }
    const secCode = String(sec.courseCode || '').toUpperCase();
    const apptSubject = String(appt.subject || '').toUpperCase();
    return Boolean(secCode) && apptSubject === secCode;
}

function computeDroppedWarnings(savedCourseSections, selectedSet, activeAppts) {
    const droppedWithBookings = [];
    for (const sec of savedCourseSections || []) {
        if (selectedSet.has(sec.id)) {
            continue;
        }
        const matching = activeAppts.filter(function (appt) {
            return isMatchingCourseAppointment(appt, sec);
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
    return droppedWithBookings;
}

function computeOverlapWarnings(activeAppts, slots, selectedSections) {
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
    return overlappingAppointments;
}

function getAcademicCopy(isStudent, saving, isDirty, hasPendingClassDraft) {
    let headingText = 'Teaching load';
    let subtitleText = 'Classes saved here appear as your teaching load for this term and match students enrolled in those sections.';
    if (isStudent) {
        headingText = 'Academic enrollment';
        subtitleText = 'Classes saved here link to matching term course sections for faculty search and schedule conflict checks.';
    }
    let saveButtonLabel = 'Save academic details';
    if (saving) {
        saveButtonLabel = 'Saving…';
    }
    let dirtyClassName = 'profile-dirty-status';
    let dirtyText = 'All changes saved';
    if (isDirty || hasPendingClassDraft) {
        dirtyClassName = 'profile-dirty-status is-dirty';
    }
    if (hasPendingClassDraft) {
        dirtyText = 'Finish or cancel your class draft before saving';
    } else if (isDirty) {
        dirtyText = 'Unsaved changes';
    }
    return { headingText, subtitleText, saveButtonLabel, dirtyClassName, dirtyText };
}

function StudentAcademicFields({ form, errors, onChange }) {
    return (
        <div className="setup-grid">
            <Field
                label="Program"
                name="program"
                value={form.program}
                onChange={onChange}
                placeholder="e.g., BS Computer Science"
                maxLength={120}
                error={errors.program}
            />
            <Field
                label="Year level"
                as="select"
                name="yearLevel"
                value={form.yearLevel}
                onChange={onChange}
                error={errors.yearLevel}
            >
                <option value="">Choose later</option>
                {YEAR_LEVELS.map(function (level) {
                    return <option key={level} value={level}>{level}</option>;
                })}
            </Field>
        </div>
    );
}

function FacultyAcademicFields({ form, errors, onChange }) {
    return (
        <div className="setup-grid">
            <Field
                label="Department"
                as="select"
                name="department"
                value={form.department}
                onChange={onChange}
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
                value={form.campus}
                onChange={onChange}
                error={errors.campus}
                required
            >
                {CAMPUSES.map(function (campus) {
                    return <option key={campus} value={campus}>{campus}</option>;
                })}
            </Field>
        </div>
    );
}

function formatDroppedNotice(item, saved) {
    let noun = 'consultations';
    if (item.appointmentCount === 1) {
        noun = 'consultation';
    }
    if (saved) {
        let verb = 'remain';
        if (item.appointmentCount === 1) {
            verb = 'remains';
        }
        return `${item.courseCode} · ${item.section} was dropped while ${item.appointmentCount} active ${noun} ${verb} scheduled.`;
    }
    return `Dropping ${item.courseCode} · ${item.section} leaves ${item.appointmentCount} active course-specific ${noun} in place.`;
}

function AcademicWarningsBox({ title, warnings, saved, keyPrefix }) {
    if (!warnings) {
        return null;
    }
    const dropped = warnings.droppedWithBookings || [];
    const overlaps = warnings.overlappingAppointments || [];
    if (dropped.length === 0 && overlaps.length === 0) {
        return null;
    }
    return (
        <div className="academic-warning-box" role="status">
            <strong>{title}</strong>
            <ul>
                {dropped.map(function (item) {
                    return (
                        <li key={`${keyPrefix}-drop-${item.sectionId}`}>
                            {formatDroppedNotice(item, saved)}
                        </li>
                    );
                })}
                {overlaps.map(function (item) {
                    return (
                        <li key={`${keyPrefix}-overlap-${item.appointmentId}-${item.sectionId}`}>
                            {item.courseCode} · {item.section} overlaps your {item.date} ({item.start}–{item.end}) consultation.
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function AcademicFormFooter({ saving, isDirty, hasPendingClassDraft, copy, onReset }) {
    return (
        <div className="profile-form-footer">
            <div className="profile-form-actions">
                <button
                    type="submit"
                    className="btn primary"
                    disabled={saving || (!isDirty && !hasPendingClassDraft)}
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
 * Academic enrollment (student) and teaching load (faculty) management tab.
 */
export default function AcademicTab({
    profileUser,
    savedCourseSections,
    role,
    isStudent,
    onAcademicSaved,
    onMetaPreviewChange,
}) {
    const { fetchProfile, updateAcademic } = useAuthState();
    const { appointments, slots } = useAppointmentData();
    const { setFeedback } = useFeedback();

    const [form, setForm] = useState(function () {
        return buildAcademicForm(profileUser, savedCourseSections);
    });
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState('');
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [hasPendingClassDraft, setHasPendingClassDraft] = useState(false);
    const [saving, setSaving] = useState(false);
    const [resetKey, setResetKey] = useState(0);

    const [catalog, setCatalog] = useState([]);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState('');
    const [academicWarnings, setAcademicWarnings] = useState(null);

    useEffect(function () {
        setForm(buildAcademicForm(profileUser, savedCourseSections));
    }, [profileUser, savedCourseSections]);

    const reloadCatalog = useCallback(function () {
        if (!isStudent) {
            return;
        }
        setCatalogLoading(true);
        setCatalogError('');
        loadCourseCatalog()
            .then(function (courseSections) {
                setCatalog(courseSections);
            })
            .catch(function (err) {
                setCatalogError(err.message || 'Unable to load course sections.');
            })
            .finally(function () {
                setCatalogLoading(false);
            });
    }, [isStudent]);

    useEffect(function () {
        reloadCatalog();
    }, [reloadCatalog]);

    useEffect(function () {
        if (typeof onMetaPreviewChange !== 'function') {
            return;
        }
        let classCount = form.classes.length;
        let affiliation = form.department;
        if (isStudent) {
            classCount = form.sectionIds.length;
            affiliation = form.program.trim();
        }
        onMetaPreviewChange({ classCount: classCount, affiliation: affiliation });
    }, [isStudent, form.classes.length, form.sectionIds.length, form.program, form.department, onMetaPreviewChange]);

    const savedSnapshot = useMemo(function () {
        return buildAcademicForm(profileUser, savedCourseSections);
    }, [profileUser, savedCourseSections]);

    const isDirty = useMemo(function () {
        return isAcademicFormDirty(form, savedSnapshot, isStudent);
    }, [form, savedSnapshot, isStudent]);

    const unassignedSections = useMemo(function () {
        if (!isStudent) {
            return [];
        }
        const selectedSet = new Set(form.sectionIds);
        return (savedCourseSections || []).filter(function (sec) {
            return !sec.facultyId && selectedSet.has(sec.id);
        });
    }, [isStudent, savedCourseSections, form.sectionIds]);

    const liveWarnings = useMemo(function () {
        if (!isStudent) {
            return { droppedWithBookings: [], overlappingAppointments: [] };
        }
        const selectedSet = new Set(form.sectionIds);
        const activeAppts = (appointments || []).filter(function (appt) {
            return appt.status === 'pending' || appt.status === 'confirmed';
        });
        const selectedSections = catalog
            .filter(function (sec) { return selectedSet.has(sec.id); })
            .concat(unassignedSections);
        return {
            droppedWithBookings: computeDroppedWarnings(savedCourseSections, selectedSet, activeAppts),
            overlappingAppointments: computeOverlapWarnings(activeAppts, slots, selectedSections),
        };
    }, [isStudent, form.sectionIds, savedCourseSections, appointments, slots, catalog, unassignedSections]);

    function updateAcademicField(name, value) {
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setErrors(function (prev) {
            if (!prev[name]) {
                return prev;
            }
            const next = Object.assign({}, prev);
            delete next[name];
            return next;
        });
        setFormError('');
    }

    function handleFieldChange(event) {
        updateAcademicField(event.target.name, event.target.value);
    }

    function handleRemoveUnassigned(sectionId) {
        updateAcademicField(
            'sectionIds',
            form.sectionIds.filter(function (id) { return id !== sectionId; })
        );
    }

    function handleReset() {
        setForm(buildAcademicForm(profileUser, savedCourseSections));
        setErrors({});
        setFormError('');
        setHasPendingClassDraft(false);
        setResetKey(function (count) { return count + 1; });
    }

    async function resolveSavedSections(res) {
        if (hasSavedCourseSections(res)) {
            return { courseSections: res.courseSections, outOfDate: false };
        }
        const refreshed = await fetchProfile();
        if (hasSavedCourseSections(refreshed)) {
            return { courseSections: refreshed.courseSections, outOfDate: false };
        }
        return { courseSections: savedCourseSections, outOfDate: true };
    }

    function handleFailureResponse(res) {
        if (res.code === 'section_unavailable' || res.code === 'section_unassigned') {
            reloadCatalog();
        }
        if (res.fieldErrors && Object.keys(res.fieldErrors).length) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(normalizeFieldErrors(res.fieldErrors));
        }
        setFormError(res.error || 'Unable to save academic details.');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (saving) {
            return;
        }
        if (!isStudent) {
            const facultyError = getFacultyPreSubmitError(form, hasPendingClassDraft);
            if (facultyError) {
                setFormError(facultyError);
                return;
            }
        }
        const nextErrors = validateAcademicForm(form, isStudent);
        if (Object.keys(nextErrors).length) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(nextErrors);
            setFormError('');
            return;
        }

        const payload = buildAcademicPayload(form, isStudent);
        setSaving(true);
        setFormError('');
        try {
            const res = await updateAcademic(payload);
            if (!res.ok) {
                handleFailureResponse(res);
                return;
            }
            const resolvedSections = await resolveSavedSections(res);
            const nextSections = resolvedSections.courseSections;
            setForm(buildAcademicForm(res.user, nextSections));
            setErrors({});
            setAcademicWarnings(res.warnings || null);
            onAcademicSaved(res.user, nextSections);
            if (resolvedSections.outOfDate) {
                setFormError('Academic details saved, but course sections may be out of date. Reload your profile to confirm them.');
            }
            setFeedback('Academic details saved.');
        } finally {
            setSaving(false);
        }
    }

    const copy = getAcademicCopy(isStudent, saving, isDirty, hasPendingClassDraft);

    return (
        <section
            id="profile-panel-academic"
            role="tabpanel"
            aria-labelledby="profile-tab-academic"
            className="card profile-panel"
        >
            <form className="setup-stack" onSubmit={handleSubmit} noValidate>
                <div className="profile-section-head">
                    <div>
                        <div className="profile-section-title-row">
                            <h2>{copy.headingText}</h2>
                            <span className="profile-term-badge">
                                {readUserField(profileUser, 'enrolledTerm', CURRENT_TERM)}
                            </span>
                        </div>
                        <p className="muted small">{copy.subtitleText}</p>
                    </div>
                </div>

                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                {formError && <div className="form-error" role="alert">{formError}</div>}

                {isStudent && (
                    <StudentAcademicFields form={form} errors={errors} onChange={handleFieldChange} />
                )}
                {!isStudent && (
                    <FacultyAcademicFields form={form} errors={errors} onChange={handleFieldChange} />
                )}

                <hr className="divider" />

                {isStudent && (
                    <>
                        <CourseSectionSelector
                            selectedIds={form.sectionIds}
                            onChange={function (ids) { updateAcademicField('sectionIds', ids); }}
                            unassignedSections={unassignedSections}
                            onRemoveUnassigned={handleRemoveUnassigned}
                            catalog={catalog}
                            catalogLoading={catalogLoading}
                            catalogError={catalogError}
                            onRetryCatalog={reloadCatalog}
                            disabled={saving}
                            error={errors.sectionIds}
                        />
                        <AcademicWarningsBox
                            title="Heads up about your existing consultations"
                            warnings={liveWarnings}
                            saved={false}
                            keyPrefix="live"
                        />
                        <AcademicWarningsBox
                            title="Saved with active consultation notices"
                            warnings={academicWarnings}
                            saved
                            keyPrefix="saved"
                        />
                    </>
                )}
                {!isStudent && (
                    <ClassScheduleEditor
                        key={resetKey}
                        role={role}
                        classes={form.classes}
                        onChange={function (nextClasses) { updateAcademicField('classes', nextClasses); }}
                        onPendingDraftChange={setHasPendingClassDraft}
                        disabled={saving}
                        collapsible
                    />
                )}

                <AcademicFormFooter
                    saving={saving}
                    isDirty={isDirty}
                    hasPendingClassDraft={hasPendingClassDraft}
                    copy={copy}
                    onReset={handleReset}
                />
            </form>
        </section>
    );
}
