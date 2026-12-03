import { useEffect, useRef, useState } from 'react';
import Field from './Field.jsx';
import {
    CAMPUSES,
    CLASS_INTERVALS,
    CLASS_MODALITIES,
    MAX_CLASS_ROWS,
    MEETING_DAY_PAIRS,
    formatCompactInterval,
    meetingDayLabel,
    modalityLabel,
    validateClassRows,
} from '../../../shared/classSchedulePolicy.mjs';
import {
    clearClassDraftFieldErrors,
    validateClassDraft,
} from '../utils/classScheduleDraft.js';
import { getClassScheduleEditorState } from '../utils/classScheduleEditorState.js';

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
    let interval = '';
    if (entry.startTime && entry.endTime) {
        interval = `${entry.startTime}|${entry.endTime}`;
    }
    return {
        courseCode: entry.courseCode || '',
        section: entry.section || '',
        meetingDays: entry.meetingDays || '',
        interval,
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
    onChange,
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

    const {
        isStudent,
        heading,
        totalCount,
        isPanelVisible,
        scheduleError,
        intervalConflicts,
    } = getClassScheduleEditorState({ role, classes, collapsible, panelOpen, editingIndex, draft });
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
        setFieldErrors(function (prev) { return clearClassDraftFieldErrors(prev, name); });
        setRowError('');
        setStatusMessage('');
    }

    function handleSaveClass() {
        if (disabled) {
            return;
        }
        const result = validateClassDraft(draft, classes, editingIndex);
        if (!result.ok) {
            setFieldErrors(result.fieldErrors);
            setRowError(result.message);
            return;
        }

        let nextClasses;
        if (editingIndex === null) {
            nextClasses = classes.concat(result.candidate);
        } else {
            nextClasses = classes.map(function (entry, idx) {
                if (idx === editingIndex) {
                    return result.candidate;
                }
                return entry;
            });
        }
        const scheduleError = validateClassRows(nextClasses);
        if (scheduleError) {
            setRowError(scheduleError);
            return;
        }

        onChange(nextClasses);
        if (editingIndex === null) {
            setStatusMessage(`Added ${result.candidate.courseCode} · ${result.candidate.section}.`);
        } else {
            setStatusMessage(`Updated ${result.candidate.courseCode} · ${result.candidate.section}.`);
        }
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
        if (!entry || disabled) {
            return;
        }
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
        if (disabled) {
            return;
        }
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
        if (disabled) {
            return;
        }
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

    let editingEntry = null;
    if (editingIndex !== null) {
        editingEntry = classes[editingIndex];
    }

    let classCountLabel = 'classes';
    if (totalCount === 1) {
        classCountLabel = 'class';
    }

    let addButtonLabel = '+ Add class';
    if (isStudent) {
        addButtonLabel = '+ Add course';
    }

    let emptyEntityLabel = 'teaching load';
    if (isStudent) {
        emptyEntityLabel = 'classes';
    }

    let panelTitle;
    let panelSubtitle;
    let saveButtonLabel;
    if (editingIndex === null) {
        if (isStudent) {
            panelTitle = 'Add a course';
            saveButtonLabel = 'Add course';
        } else {
            panelTitle = 'Add a class';
            saveButtonLabel = 'Add class';
        }
        panelSubtitle = 'Select an MH or TF meeting pattern and 90-minute period.';
    } else {
        panelTitle = `Editing ${editingEntry?.courseCode} · ${editingEntry?.section}`;
        panelSubtitle = 'Update details below or cancel to keep the existing entry.';
        saveButtonLabel = 'Update class';
    }

    let roomPlaceholder = 'e.g., GK201';
    if (draft.mode === 'online') {
        roomPlaceholder = 'e.g., Zoom / Canvas';
    }

function canShowAddClassButton({ collapsible, isPanelVisible, totalCount }) {
    if (!collapsible || isPanelVisible) {
        return false;
    }
    return totalCount < MAX_CLASS_ROWS;
}

function canCancelClassEdit({ editingIndex, collapsible, totalCount }) {
    if (editingIndex !== null) {
        return true;
    }
    return Boolean(collapsible && totalCount > 0);
}

    const showAddButton = canShowAddClassButton({ collapsible, isPanelVisible, totalCount });
    const showCancelButton = canCancelClassEdit({ editingIndex, collapsible, totalCount });

    return (
        <div className="class-editor">
            <div className="class-editor-head">
                <div className="class-editor-head-main">
                    <h2>{heading}</h2>
                    <span className="profile-count-chip">
                        {totalCount} {classCountLabel}
                    </span>
                </div>
                {showAddButton && (
                    <button
                        type="button"
                        className="btn sm"
                        disabled={disabled}
                        onClick={handleOpenAddPanel}
                    >
                        {addButtonLabel}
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

            {totalCount === 0 && (
                <p className="muted small class-empty">
                    No {emptyEntityLabel} added yet. Add each class using its MH or TF meeting pattern and 90-minute period.
                </p>
            )}
            {totalCount > 0 && (
                <ul className="class-rows">
                    {classes.map(function (entry, index) {
                        const label = `${entry.courseCode} ${entry.section}`;
                        const isEditing = editingIndex === index;
                        let rowClassName = 'class-row';
                        if (isEditing) {
                            rowClassName = 'class-row is-editing';
                        }
                        return (
                            <li
                                key={`${entry.courseCode}-${entry.section}-${index}`}
                                className={rowClassName}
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
                        <h3>{panelTitle}</h3>
                        <span className="muted small">{panelSubtitle}</span>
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
                                let optionLabel = item.label;
                                if (conflict) {
                                    const takenBy = `${conflict.entry.courseCode || 'Class'} (${conflict.entry.section || 'section'})`;
                                    optionLabel = `${item.label} — conflicts with ${takenBy}`;
                                }
                                return (
                                    <option
                                        key={item.value}
                                        value={item.value}
                                        disabled={Boolean(conflict)}
                                    >
                                        {optionLabel}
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
                                placeholder={roomPlaceholder}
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
                            {saveButtonLabel}
                        </button>
                        {showCancelButton && (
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
