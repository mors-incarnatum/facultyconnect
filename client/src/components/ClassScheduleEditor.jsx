import { useEffect, useRef, useState } from 'react';
import Field from './Field.jsx';
import { formatSectionSchedule } from '../utils/enrollment.js';
import {
    CAMPUSES,
    CLASS_INTERVALS,
    CLASS_MODALITIES,
    MAX_CLASS_ROWS,
    MEETING_DAY_PAIRS,
    findIntervalByValue,
    findClassScheduleConflict,
    formatCompactInterval,
    meetingDayLabel,
    modalityLabel,
    normalizeClassRow,
    validateClassRows,
} from '../../../shared/classSchedulePolicy.mjs';

const EMPTY_DRAFT = {
    courseCode: '',
    section: '',
    meetingDays: '',
    interval: '',
    mode: '',
    campus: '',
    room: '',
};

function draftFromEntry(entry) {
    return {
        courseCode: entry.courseCode || '',
        section: entry.section || '',
        meetingDays: entry.meetingDays || '',
        interval: entry.startTime && entry.endTime ? `${entry.startTime}|${entry.endTime}` : '',
        mode: entry.mode || '',
        campus: entry.campus || '',
        room: entry.room || '',
    };
}

function hasAnyDraftValue(draft) {
    return Object.values(draft).some(function (value) {
        return typeof value === 'string' && value.trim().length > 0;
    });
}

export default function ClassScheduleEditor({
    role,
    classes = [],
    legacySections = [],
    onChange,
    onRemoveLegacy,
    onPendingDraftChange,
    disabled = false,
    collapsible = false,
}) {
    const [draft, setDraft] = useState(EMPTY_DRAFT);
    const [editingIndex, setEditingIndex] = useState(null);
    const [panelOpen, setPanelOpen] = useState(false);
    const [fieldErrors, setFieldErrors] = useState({});
    const [rowError, setRowError] = useState('');
    const [statusMessage, setStatusMessage] = useState('');
    const courseCodeRef = useRef(null);
    const shouldFocusCourseRef = useRef(false);

    const isStudent = role === 'student';
    const heading = isStudent ? 'Your enrollment' : 'Your teaching load';
    const totalCount = classes.length + legacySections.length;
    const isPanelVisible = !collapsible || panelOpen || editingIndex !== null || totalCount === 0;
    const scheduleError = validateClassRows(classes, legacySections);
    const occupiedEntries = classes
        .filter(function (_entry, index) { return index !== editingIndex; })
        .concat(legacySections);
    const intervalConflicts = new Map(CLASS_INTERVALS.map(function (item) {
        const conflict = draft.meetingDays
            ? findClassScheduleConflict({
                meetingDays: draft.meetingDays,
                startTime: item.start,
                endTime: item.end,
            }, occupiedEntries)
            : null;
        return [item.value, conflict];
    }));
    const selectedIntervalConflict = intervalConflicts.get(draft.interval);

    useEffect(function () {
        if (typeof onPendingDraftChange === 'function') {
            onPendingDraftChange(editingIndex !== null || hasAnyDraftValue(draft));
        }
    }, [draft, editingIndex, onPendingDraftChange]);

    useEffect(function () {
        if (isPanelVisible && shouldFocusCourseRef.current) {
            shouldFocusCourseRef.current = false;
            if (courseCodeRef.current) {
                courseCodeRef.current.focus();
            }
        }
    }, [isPanelVisible]);

    function handleDraftChange(event) {
        const { name, value } = event.target;
        setDraft(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setFieldErrors(function (prev) {
            if (!prev[name] && !(name === 'meetingDays' && prev.interval)) return prev;
            const next = Object.assign({}, prev);
            delete next[name];
            if (name === 'meetingDays') {
                delete next.interval;
            }
            return next;
        });
        setRowError('');
        setStatusMessage('');
    }

    function validateDraft() {
        const errors = {};
        const courseCode = draft.courseCode.trim().toUpperCase();
        const section = draft.section.trim().toUpperCase();
        const meetingDays = draft.meetingDays.trim().toUpperCase();
        const interval = findIntervalByValue(draft.interval);
        const mode = draft.mode.trim().toLowerCase();
        const campus = draft.campus.trim();
        const room = draft.room.trim();

        if (!courseCode || courseCode.length > 24) {
            errors.courseCode = 'Enter a course code (1 to 24 characters).';
        }
        if (!section || section.length > 24) {
            errors.section = 'Enter a section (1 to 24 characters).';
        }
        if (!MEETING_DAY_PAIRS.some(function (pair) { return pair.value === meetingDays; })) {
            errors.meetingDays = 'Choose MH or TF.';
        }
        if (!interval) {
            errors.interval = 'Choose one of the listed time intervals.';
        }
        if (!CLASS_MODALITIES.some(function (item) { return item.value === mode; })) {
            errors.mode = 'Choose a modality.';
        }
        if (!CAMPUSES.includes(campus)) {
            errors.campus = 'Choose Manila or Laguna.';
        }
        if (!room || room.length > 60) {
            errors.room = 'Enter a room or meeting place (1 to 60 characters).';
        }

        if (Object.keys(errors).length) {
            return {
                ok: false,
                fieldErrors: errors,
                message: 'Complete all class details using valid values before saving this class.',
            };
        }

        const candidate = normalizeClassRow({
            courseCode: courseCode,
            section: section,
            meetingDays: meetingDays,
            startTime: interval.start,
            endTime: interval.end,
            mode: mode,
            campus: campus,
            room: room,
        });

        const duplicateEditable = classes.some(function (entry, index) {
            return index !== editingIndex
                && entry.courseCode.toUpperCase() === candidate.courseCode
                && entry.section.toUpperCase() === candidate.section;
        });
        const duplicateLegacy = legacySections.some(function (sec) {
            return String(sec.courseCode || '').toUpperCase() === candidate.courseCode
                && String(sec.section || '').toUpperCase() === candidate.section;
        });
        if (duplicateEditable || duplicateLegacy) {
            return {
                ok: false,
                fieldErrors: { courseCode: 'Already listed.', section: 'Already listed.' },
                message: 'That course code and section are already listed.',
            };
        }

        if (editingIndex === null && totalCount >= MAX_CLASS_ROWS) {
            return {
                ok: false,
                fieldErrors: {},
                message: `You can list at most ${MAX_CLASS_ROWS} classes.`,
            };
        }

        return { ok: true, candidate: candidate };
    }

    function handleSaveClass() {
        if (disabled) return;
        const result = validateDraft();
        if (!result.ok) {
            setFieldErrors(result.fieldErrors);
            setRowError(result.message);
            return;
        }

        const nextClasses = editingIndex === null
            ? classes.concat(result.candidate)
            : classes.map(function (entry, idx) {
                return idx === editingIndex ? result.candidate : entry;
            });
        const scheduleError = validateClassRows(nextClasses, legacySections);
        if (scheduleError) {
            setRowError(scheduleError);
            return;
        }

        onChange(nextClasses);
        setStatusMessage(
            editingIndex === null
                ? `Added ${result.candidate.courseCode} · ${result.candidate.section}.`
                : `Updated ${result.candidate.courseCode} · ${result.candidate.section}.`
        );
        setDraft(EMPTY_DRAFT);
        setEditingIndex(null);
        setFieldErrors({});
        setRowError('');
        if (collapsible) {
            setPanelOpen(false);
        } else if (courseCodeRef.current) {
            courseCodeRef.current.focus();
        }
    }

    function handleEditClass(index) {
        const entry = classes[index];
        if (!entry || disabled) return;
        setDraft(draftFromEntry(entry));
        setEditingIndex(index);
        setPanelOpen(true);
        setFieldErrors({});
        setRowError('');
        setStatusMessage('');
        shouldFocusCourseRef.current = true;
        if (courseCodeRef.current) {
            courseCodeRef.current.focus();
        }
    }

    function handleRemoveClass(index) {
        if (disabled) return;
        const target = classes[index];
        const nextClasses = classes.filter(function (_item, idx) { return idx !== index; });
        onChange(nextClasses);
        if (editingIndex === index) {
            setDraft(EMPTY_DRAFT);
            setEditingIndex(null);
            setPanelOpen(false);
            setFieldErrors({});
            setRowError('');
        } else if (editingIndex !== null && editingIndex > index) {
            setEditingIndex(editingIndex - 1);
        }
        if (target) {
            setStatusMessage(`Removed ${target.courseCode} · ${target.section}.`);
        }
    }

    function handleCancelEdit() {
        setDraft(EMPTY_DRAFT);
        setEditingIndex(null);
        setPanelOpen(false);
        setFieldErrors({});
        setRowError('');
        setStatusMessage('');
    }

    function handleOpenAddPanel() {
        if (disabled) return;
        setDraft(EMPTY_DRAFT);
        setEditingIndex(null);
        setFieldErrors({});
        setRowError('');
        setStatusMessage('');
        shouldFocusCourseRef.current = true;
        setPanelOpen(true);
    }

    function handleInputKeyDown(event) {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            handleSaveClass();
        }
    }

    const editingEntry = editingIndex !== null ? classes[editingIndex] : null;

    return (
        <div className="class-editor">
            <div className="class-editor-head">
                <div className="class-editor-head-main">
                    <h2>{heading}</h2>
                    <span className="profile-count-chip">
                        {totalCount} {totalCount === 1 ? 'class' : 'classes'}
                    </span>
                </div>
                {collapsible && !isPanelVisible && totalCount < MAX_CLASS_ROWS && (
                    <button
                        type="button"
                        className="btn sm"
                        disabled={disabled}
                        onClick={handleOpenAddPanel}
                    >
                        {isStudent ? '+ Add course' : '+ Add class'}
                    </button>
                )}
            </div>

            {statusMessage && (
                <p className="class-status muted small" role="status" aria-live="polite">
                    {statusMessage}
                </p>
            )}
            {scheduleError && (
                <div className="form-error" role="alert">
                    {scheduleError}
                </div>
            )}

            {totalCount === 0 ? (
                <p className="muted small class-empty">
                    No {isStudent ? 'classes' : 'teaching load'} added yet. Add each class using its MH or TF meeting pattern and 90-minute period.
                </p>
            ) : (
                <ul className="class-rows">
                    {legacySections.map(function (sec) {
                        const raw = sec.rawSection || sec;
                        const label = `${sec.courseCode} ${sec.section}`;
                        return (
                            <li key={sec.id} className="class-row">
                                <div className="class-row-info">
                                    <div className="class-row-title">
                                        <strong>{sec.courseCode}</strong>
                                        <span className="class-row-section">{sec.section}</span>
                                        {sec.courseName && sec.courseName !== sec.courseCode && (
                                            <span className="muted small">{sec.courseName}</span>
                                        )}
                                    </div>
                                    <div className="class-row-meta muted small">
                                        {formatSectionSchedule(raw) || 'Existing schedule'} · Existing schedule
                                    </div>
                                </div>
                                <div className="class-row-actions">
                                    {typeof onRemoveLegacy === 'function' && (
                                        <button
                                            type="button"
                                            className="btn sm btn-ghost-danger"
                                            disabled={disabled}
                                            aria-label={`Remove ${label}`}
                                            onClick={function () {
                                                onRemoveLegacy(sec.id);
                                                setStatusMessage(`Removed ${sec.courseCode} · ${sec.section}.`);
                                            }}
                                        >
                                            Remove
                                        </button>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                    {classes.map(function (entry, index) {
                        const label = `${entry.courseCode} ${entry.section}`;
                        const isEditing = editingIndex === index;
                        return (
                            <li
                                key={`${entry.courseCode}-${entry.section}-${index}`}
                                className={`class-row${isEditing ? ' is-editing' : ''}`}
                            >
                                <div className="class-row-info">
                                    <div className="class-row-title">
                                        <strong>{entry.courseCode}</strong>
                                        <span className="class-row-section">{entry.section}</span>
                                        <span className="class-row-time" title={meetingDayLabel(entry.meetingDays)}>
                                            {entry.meetingDays} · {formatCompactInterval(entry.startTime, entry.endTime)}
                                        </span>
                                    </div>
                                    <div className="class-row-meta muted small">
                                        {modalityLabel(entry.mode)} · {entry.campus} · {entry.room}
                                    </div>
                                </div>
                                <div className="class-row-actions">
                                    <button
                                        type="button"
                                        className="btn sm"
                                        disabled={disabled}
                                        aria-label={`Edit ${label}`}
                                        onClick={function () { handleEditClass(index); }}
                                    >
                                        Edit
                                    </button>
                                    <button
                                        type="button"
                                        className="btn sm btn-ghost-danger"
                                        disabled={disabled}
                                        aria-label={`Remove ${label}`}
                                        onClick={function () { handleRemoveClass(index); }}
                                    >
                                        Remove
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            {isPanelVisible && (
                <div className="class-editor-panel">
                    <div className="class-editor-panel-head">
                        <h3>
                            {editingIndex === null
                                ? (isStudent ? 'Add a course' : 'Add a class')
                                : `Editing ${editingEntry?.courseCode} · ${editingEntry?.section}`}
                        </h3>
                        <span className="muted small">
                            {editingIndex === null
                                ? 'Select an MH or TF meeting pattern and 90-minute period.'
                                : 'Update details below or cancel to keep the existing entry.'}
                        </span>
                    </div>

                    <div className="class-editor-grid">
                        <Field
                            ref={courseCodeRef}
                            label="Course code"
                            name="courseCode"
                            value={draft.courseCode}
                            onChange={handleDraftChange}
                            onKeyDown={handleInputKeyDown}
                            placeholder="e.g., CCDSALG"
                            maxLength={24}
                            error={fieldErrors.courseCode}
                            disabled={disabled}
                        />
                        <Field
                            label="Section"
                            name="section"
                            value={draft.section}
                            onChange={handleDraftChange}
                            onKeyDown={handleInputKeyDown}
                            placeholder="e.g., S11"
                            maxLength={24}
                            error={fieldErrors.section}
                            disabled={disabled}
                        />
                        <Field
                            label="Meeting day"
                            as="select"
                            name="meetingDays"
                            value={draft.meetingDays}
                            onChange={handleDraftChange}
                            error={fieldErrors.meetingDays}
                            disabled={disabled}
                        >
                            <option value="">Choose MH or TF</option>
                            {MEETING_DAY_PAIRS.map(function (pair) {
                                return <option key={pair.value} value={pair.value}>{pair.label}</option>;
                            })}
                        </Field>
                        <Field
                            label="Time interval"
                            as="select"
                            name="interval"
                            value={draft.interval}
                            onChange={handleDraftChange}
                            error={fieldErrors.interval || selectedIntervalConflict?.message}
                            disabled={disabled}
                        >
                            <option value="">Choose a time interval</option>
                            {CLASS_INTERVALS.map(function (item) {
                                const conflict = intervalConflicts.get(item.value);
                                const takenBy = conflict
                                    ? `${conflict.entry.courseCode || 'Class'} (${conflict.entry.section || 'section'})`
                                    : '';
                                return (
                                    <option
                                        key={item.value}
                                        value={item.value}
                                        disabled={Boolean(conflict)}
                                    >
                                        {conflict ? `${item.label} — conflicts with ${takenBy}` : item.label}
                                    </option>
                                );
                            })}
                        </Field>
                        <div className="class-editor-row-3">
                            <Field
                                label="Modality"
                                as="select"
                                name="mode"
                                value={draft.mode}
                                onChange={handleDraftChange}
                                error={fieldErrors.mode}
                                disabled={disabled}
                            >
                                <option value="">Choose modality</option>
                                {CLASS_MODALITIES.map(function (item) {
                                    return <option key={item.value} value={item.value}>{item.label}</option>;
                                })}
                            </Field>
                            <Field
                                label="Campus"
                                as="select"
                                name="campus"
                                value={draft.campus}
                                onChange={handleDraftChange}
                                error={fieldErrors.campus}
                                disabled={disabled}
                            >
                                <option value="">Choose campus</option>
                                {CAMPUSES.map(function (campus) {
                                    return <option key={campus} value={campus}>{campus}</option>;
                                })}
                            </Field>
                            <Field
                                label="Room or meeting place"
                                name="room"
                                value={draft.room}
                                onChange={handleDraftChange}
                                onKeyDown={handleInputKeyDown}
                                placeholder={draft.mode === 'online' ? 'e.g., Zoom / Canvas' : 'e.g., GK201'}
                                maxLength={60}
                                error={fieldErrors.room}
                                disabled={disabled}
                            />
                        </div>
                    </div>

                    {rowError && (
                        <div className="form-error" role="alert">
                            {rowError}
                        </div>
                    )}

                    <div className="btn-row class-editor-actions">
                        <button
                            type="button"
                            className="btn"
                            disabled={disabled}
                            onClick={handleSaveClass}
                        >
                            {editingIndex === null ? (isStudent ? 'Add course' : 'Add class') : 'Update class'}
                        </button>
                        {(editingIndex !== null || (collapsible && totalCount > 0)) && (
                            <button
                                type="button"
                                className="btn"
                                disabled={disabled}
                                onClick={handleCancelEdit}
                            >
                                Cancel
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
