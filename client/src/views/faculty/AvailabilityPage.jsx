import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../hooks/useApp.js';
import { intervalsOf, validateWeeklyHours, isValidException } from '../../utils/presentation.js';
import PageHead from '../../components/PageHead.jsx';
import AvailabilityTabs from '../../components/AvailabilityTabs.jsx';
import { fmtShort, addDays, addMinutes, minutesBetween } from '../../utils/format.js';
import WeeklyScheduleEditor from './components/WeeklyScheduleEditor.jsx';
import ExceptionManager, { exceptionKey, normalizeException } from './components/ExceptionManager.jsx';
import AddSlotModal from './components/AddSlotModal.jsx';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function createDefaultSlotForm(today, location, campus) {
    return {
        date: today,
        start: '14:00',
        end: '14:30',
        mode: 'in-person',
        location: location || '',
        campus: campus || 'Manila',
    };
}

function isValidExceptionRange(start, end, today, lastDate) {
    if (!isValidException({ start: start, end: end })) {
        return false;
    }
    return start >= today && end <= lastDate;
}

function validateOneOffSlot(slotForm, today) {
    if (!slotForm.date || !slotForm.start || !slotForm.end || !slotForm.location.trim()) {
        return 'Enter a date, start time, end time, and location.';
    }
    if (slotForm.date < today) {
        return 'Choose today or a future date.';
    }
    if (!TIME_PATTERN.test(slotForm.start) || !TIME_PATTERN.test(slotForm.end)) {
        return 'Enter valid start and end times.';
    }
    const duration = minutesBetween(slotForm.start, slotForm.end);
    if (duration <= 0) {
        return 'End time must be after start time on the same day.';
    }
    if (duration !== 30) {
        return 'Each consultation slot must be 30 minutes.';
    }
    return '';
}

function AvailabilityPage() {
    const {
        today,
        user,
        facultySchedule,
        saveFacultySchedule,
        scheduleDraft,
        setScheduleDraft,
        setFeedback,
        saveFacultySlot,
    } = useApp();
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [date, setDate] = useState(today);
    const [endDate, setEndDate] = useState(today);
    const [activeCopyDay, setActiveCopyDay] = useState(null);
    const [copyTargetDays, setCopyTargetDays] = useState([]);
    const [error, setError] = useState('');
    const [submittingSchedule, setSubmittingSchedule] = useState(false);

    const draft = scheduleDraft || facultySchedule;
    const isDirty = Boolean(scheduleDraft);
    const publishWeeks = Number(draft.weeks) || 4;
    const lastDate = addDays(today, publishWeeks * 7 - 1);
    const defaultLocation = draft.location || (user && user.office) || '';
    const defaultCampus = draft.campus || (user && user.campus) || 'Manila';

    const hasAddTrigger = searchParams.has('add') || location.hash === '#add-slot';
    const [showAddModal, setShowAddModal] = useState(hasAddTrigger);
    const [slotForm, setSlotForm] = useState(function () {
        return createDefaultSlotForm(today, defaultLocation, defaultCampus);
    });
    const [slotError, setSlotError] = useState('');
    const [submittingSlot, setSubmittingSlot] = useState(false);

    useEffect(function () {
        if (hasAddTrigger) {
            setSlotForm(createDefaultSlotForm(today, defaultLocation, defaultCampus));
            setSlotError('');
            setShowAddModal(true);
        }
    }, [hasAddTrigger, today, defaultLocation, defaultCampus]);

    function clearAddUrlTrigger() {
        if (searchParams.has('add')) {
            const next = new URLSearchParams(searchParams);
            next.delete('add');
            setSearchParams(next, { replace: true });
        }
        if (location.hash === '#add-slot') {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('add');
            const suffix = nextParams.toString() ? `?${nextParams.toString()}` : '';
            navigate(`${location.pathname}${suffix}`, { replace: true });
        }
    }

    function changeDraft(next) {
        setScheduleDraft(next);
        setError('');
    }

    function updateDay(dayIndex, fields) {
        changeDraft(Object.assign({}, draft, {
            weekly: draft.weekly.map(function (row, index) {
                if (index !== dayIndex) return row;
                return {
                    day: row.day,
                    enabled: fields.enabled !== undefined ? fields.enabled : row.enabled,
                    intervals: fields.intervals !== undefined ? fields.intervals : intervalsOf(row),
                };
            }),
        }));
    }

    function handleIntervalChange(dayIndex, intervalIndex, event) {
        const { name, value } = event.target;
        const intervals = intervalsOf(draft.weekly[dayIndex]).map(function (interval, index) {
            return index === intervalIndex ? Object.assign({}, interval, { [name]: value }) : interval;
        });
        updateDay(dayIndex, { intervals: intervals });
    }

    function handleToggleCopyDrawer(nextDay) {
        setActiveCopyDay(nextDay);
        setCopyTargetDays([]);
    }

    function handleToggleCopyTarget(dayIndex) {
        setCopyTargetDays(function (prev) {
            return prev.includes(dayIndex)
                ? prev.filter(function (d) { return d !== dayIndex; })
                : prev.concat([dayIndex]);
        });
    }

    function handleApplyCopy(sourceIndex, targetIndices) {
        const source = draft.weekly[sourceIndex];
        changeDraft(Object.assign({}, draft, {
            weekly: draft.weekly.map(function (row, index) {
                if (!targetIndices.includes(index)) {
                    return row;
                }
                return {
                    day: row.day,
                    enabled: source.enabled,
                    intervals: structuredClone(intervalsOf(source)),
                };
            }),
        }));
        setActiveCopyDay(null);
        setCopyTargetDays([]);
    }

    function handleWeeksChange(event) {
        const nextWeeks = Number(event.target.value);
        const nextLastDate = addDays(today, nextWeeks * 7 - 1);
        if (date > nextLastDate) {
            setDate(nextLastDate);
        }
        if (endDate > nextLastDate) {
            setEndDate(nextLastDate);
        }
        const prunedExceptions = (draft.exceptions || []).filter(function (item) {
            const range = normalizeException(item);
            return range.start <= nextLastDate && range.end <= nextLastDate;
        });
        const removedCount = (draft.exceptions || []).length - prunedExceptions.length;
        changeDraft(Object.assign({}, draft, {
            weeks: nextWeeks,
            exceptions: prunedExceptions,
        }));
        if (removedCount > 0) {
            setFeedback(`Removed ${removedCount} out-of-range exception(s) beyond ${nextWeeks} ${nextWeeks === 1 ? 'week' : 'weeks'}.`);
        }
    }

    function handleStartDateChange(event) {
        const { value } = event.target;
        setDate(value);
        setEndDate(function (prev) {
            return prev < value ? value : prev;
        });
    }

    function handleAddException() {
        const horizonText = publishWeeks === 1 ? '1 week' : `${publishWeeks} weeks`;
        if (!isValidExceptionRange(date, endDate, today, lastDate)) {
            setError(`Choose an exception range within the next ${horizonText}.`);
            return;
        }
        const candidateKey = `${date}-${endDate}`;
        const exists = (draft.exceptions || []).some(function (item) {
            return exceptionKey(item) === candidateKey;
        });
        if (exists) {
            setError('That exception range is already listed.');
            return;
        }
        changeDraft(Object.assign({}, draft, {
            exceptions: (draft.exceptions || []).concat([{ start: date, end: endDate }]),
        }));
    }

    function handleRemoveException(targetKey) {
        changeDraft(Object.assign({}, draft, {
            exceptions: (draft.exceptions || []).filter(function (item) {
                return exceptionKey(item) !== targetKey;
            }),
        }));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submittingSchedule) {
            return;
        }
        const weeklyError = validateWeeklyHours(draft.weekly, defaultLocation);
        if (weeklyError) {
            setError(weeklyError);
            return;
        }
        const hasInvalidException = (draft.exceptions || []).some(function (item) {
            return !isValidException(item);
        });
        if (hasInvalidException) {
            setError('Choose valid exception dates.');
            return;
        }
        setSubmittingSchedule(true);
        try {
            const result = await saveFacultySchedule(draft);
            if (!result.ok) {
                setError(result.error);
                return;
            }
            const horizonText = publishWeeks === 1 ? '1 week' : `${publishWeeks} weeks`;
            navigate('/faculty/availability/saved', {
                state: {
                    published: true,
                    weeks: publishWeeks,
                    feedback: `Availability published for the next ${horizonText}.`,
                },
            });
        } finally {
            setSubmittingSchedule(false);
        }
    }

    function handleDiscard() {
        setScheduleDraft(null);
        setError('');
        setActiveCopyDay(null);
        setCopyTargetDays([]);
        setFeedback('Draft discarded. Published schedule retained.');
    }

    function handleOpenAddModal() {
        setSlotForm(createDefaultSlotForm(today, defaultLocation, defaultCampus));
        setSlotError('');
        setShowAddModal(true);
    }

    function handleCloseAddModal() {
        setShowAddModal(false);
        setSlotError('');
        clearAddUrlTrigger();
    }

    function handleSlotChange(event) {
        const { name, value } = event.target;
        setSlotForm(function (prev) {
            const next = Object.assign({}, prev, { [name]: value });
            if (name === 'mode') {
                next.campus = value === 'online' ? '' : (prev.campus || defaultCampus || 'Manila');
            }
            if (name === 'start' && TIME_PATTERN.test(value)) {
                const startMins = minutesBetween('00:00', value);
                if (startMins + 30 < 24 * 60) {
                    next.end = addMinutes(value, 30);
                }
            }
            return next;
        });
        setSlotError('');
    }

    async function handleSaveSlot(event) {
        event.preventDefault();
        if (submittingSlot) {
            return;
        }
        const validationError = validateOneOffSlot(slotForm, today);
        if (validationError) {
            setSlotError(validationError);
            return;
        }
        setSubmittingSlot(true);
        try {
            const result = await saveFacultySlot(slotForm);
            if (!result.ok) {
                setSlotError(result.error);
                return;
            }
            setShowAddModal(false);
            navigate('/faculty/availability/saved', {
                state: {
                    slot: result.slot || slotForm,
                    feedback: `Availability slot added for ${fmtShort(slotForm.date)} · ${slotForm.start} – ${slotForm.end}.`,
                },
            });
        } finally {
            setSubmittingSlot(false);
        }
    }

    return (
        <>
            <PageHead
                title="Availability manager"
                subtitle="Set weekly consultation hours, manage date exceptions, and add one-off availability."
            />
            <AvailabilityTabs>
                <button type="button" className="btn primary" onClick={handleOpenAddModal}>+ Add availability</button>
                <span className={`schedule-state ${isDirty ? 'dirty' : ''}`} role="status">
                    {isDirty ? 'Unsaved draft · retained during navigation' : 'Published schedule'}
                </span>
            </AvailabilityTabs>
            <form onSubmit={handleSubmit} noValidate>
                {error && <div className="form-error" role="alert">{error}</div>}
                <div className="faculty-manager">
                    <WeeklyScheduleEditor
                        draft={draft}
                        defaultLocation={defaultLocation}
                        defaultCampus={defaultCampus}
                        publishWeeks={publishWeeks}
                        activeCopyDay={activeCopyDay}
                        copyTargetDays={copyTargetDays}
                        onUpdateDay={updateDay}
                        onIntervalChange={handleIntervalChange}
                        onToggleCopyDrawer={handleToggleCopyDrawer}
                        onToggleCopyTarget={handleToggleCopyTarget}
                        onApplyCopy={handleApplyCopy}
                        onCancelCopy={function () { handleToggleCopyDrawer(null); }}
                        onWeeksChange={handleWeeksChange}
                    />
                    <ExceptionManager
                        today={today}
                        lastDate={lastDate}
                        publishWeeks={publishWeeks}
                        date={date}
                        endDate={endDate}
                        exceptions={draft.exceptions || []}
                        onStartDateChange={handleStartDateChange}
                        onEndDateChange={function (event) { setEndDate(event.target.value); }}
                        onAddException={handleAddException}
                        onRemoveException={handleRemoveException}
                    />
                </div>
                <div className="draft-controls">
                    <button className="btn primary" type="submit" disabled={submittingSchedule}>
                        {submittingSchedule ? 'Saving…' : 'Save changes'}
                    </button>
                    <button className="btn" type="button" disabled={!isDirty || submittingSchedule} onClick={handleDiscard}>
                        Discard draft
                    </button>
                    <span>{isDirty ? 'Unsaved changes' : 'No unsaved changes'}</span>
                </div>
            </form>

            {showAddModal && (
                <AddSlotModal
                    today={today}
                    slotForm={slotForm}
                    slotError={slotError}
                    submitting={submittingSlot}
                    onChange={handleSlotChange}
                    onSubmit={handleSaveSlot}
                    onClose={handleCloseAddModal}
                />
            )}
        </>
    );
}

export default AvailabilityPage;
