import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthState, useClockState, useFacultyWorkspace, useFeedback } from '../../hooks/useApp.js';
import { intervalsOf, isValidException, defaultWeeklyHours } from '../../utils/presentation.js';
import PageHead from '../../components/PageHead.jsx';
import AvailabilityTabs from '../../components/AvailabilityTabs.jsx';
import { addDays } from '../../utils/format.js';
import WeeklyScheduleEditor from './components/WeeklyScheduleEditor.jsx';
import ExceptionManager, { exceptionKey, normalizeException } from './components/ExceptionManager.jsx';
import AddSlotModal from './components/AddSlotModal.jsx';
import FormErrorSummary from '../../components/FormErrorSummary.jsx';
import { normalizeFieldErrors } from '../../utils/validation.js';
import { MAX_EXCEPTIONS, SCHEDULE_WEEKDAYS } from '../../../../shared/schedulePolicy.mjs';
import useOneOffAvailability from './useOneOffAvailability.js';
import { sortExceptions, validateExceptionAddition, validateWeeklyDraft } from './weeklyScheduleValidation.js';

function AvailabilityPage() {
    const { today, now } = useClockState();
    const { user } = useAuthState();
    const { facultySchedule, saveFacultySchedule, scheduleDraft, setScheduleDraft, saveFacultySlot } = useFacultyWorkspace();
    const { setFeedback } = useFeedback();
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [date, setDate] = useState(today);
    const [endDate, setEndDate] = useState(today);
    const [activeCopyDay, setActiveCopyDay] = useState(null);
    const [copyTargetDays, setCopyTargetDays] = useState([]);
    const [error, setError] = useState('');
    const [scheduleErrors, setScheduleErrors] = useState({});
    const [scheduleSubmitAttempt, setScheduleSubmitAttempt] = useState(0);
    const [submittingSchedule, setSubmittingSchedule] = useState(false);

    const savedOrDraft = scheduleDraft || facultySchedule;
    let weekdayRows = [];
    if (Array.isArray(savedOrDraft.weekly)) {
        weekdayRows = savedOrDraft.weekly;
    }
    const draft = {
        ...savedOrDraft,
        weekly: SCHEDULE_WEEKDAYS.map(function (day) {
            return weekdayRows.find(function (row) { return row?.day === day; })
                || { day: day, enabled: false, intervals: [] };
        }),
    };
    const isDirty = Boolean(scheduleDraft);
    const publishWeeks = Number(draft.weeks) || 4;
    const lastDate = addDays(today, publishWeeks * 7 - 1);
    const defaultLocation = draft.location || (user && user.office) || '';
    const defaultCampus = draft.campus || (user && user.campus) || 'Manila';

    const hasAddTrigger = searchParams.has('add') || location.hash === '#add-slot';
    function clearAddUrlTrigger() {
        if (searchParams.has('add')) {
            const next = new URLSearchParams(searchParams);
            next.delete('add');
            setSearchParams(next, { replace: true });
        }
        if (location.hash === '#add-slot') {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('add');
            let suffix = '';
            if (nextParams.toString()) {
                suffix = `?${nextParams.toString()}`;
            }
            navigate(`${location.pathname}${suffix}`, { replace: true });
        }
    }

    const oneOffAvailability = useOneOffAvailability({
        today,
        now,
        defaultLocation,
        defaultCampus,
        saveFacultySlot,
        hasAddTrigger,
        clearAddUrlTrigger,
    });

    function changeDraft(next) {
        setScheduleDraft(next);
        setError('');
        setScheduleErrors({});
    }

    function shouldSeedDefaultIntervals(fields, row, intervals) {
        if (fields.enabled !== true) {
            return false;
        }
        if (row.enabled) {
            return false;
        }
        return intervals.length === 0;
    }

    function isExceptionWithinHorizon(start, end, today, lastDate) {
        if (!isValidException({ start, end })) {
            return false;
        }
        if (start < today) {
            return false;
        }
        return end <= lastDate;
    }

    function updateDay(dayIndex, fields) {
        changeDraft(Object.assign({}, draft, {
            weekly: draft.weekly.map(function (row, index) {
                if (index !== dayIndex) {
                    return row;
                }
                let intervals = intervalsOf(row);
                if (fields.intervals !== undefined) {
                    intervals = fields.intervals;
                }
                if (shouldSeedDefaultIntervals(fields, row, intervals)) {
                    const defaultRow = defaultWeeklyHours(defaultLocation, defaultCampus).find(function (item) {
                        return item.day === row.day;
                    });
                    intervals = intervalsOf(defaultRow);
                }
                let nextEnabled = row.enabled;
                if (fields.enabled !== undefined) {
                    nextEnabled = fields.enabled;
                }
                return {
                    day: row.day,
                    enabled: nextEnabled,
                    intervals: intervals,
                };
            }),
        }));
    }

    function handleIntervalChange(dayIndex, intervalIndex, event) {
        const { name, value } = event.target;
        const intervals = intervalsOf(draft.weekly[dayIndex]).map(function (interval, index) {
            if (index === intervalIndex) {
                return Object.assign({}, interval, { [name]: value });
            }
            return interval;
        });
        updateDay(dayIndex, { intervals: intervals });
    }

    function handleToggleCopyDrawer(nextDay) {
        setActiveCopyDay(nextDay);
        setCopyTargetDays([]);
    }

    function handleToggleCopyTarget(dayIndex) {
        setCopyTargetDays(function (prev) {
            if (prev.includes(dayIndex)) {
                return prev.filter(function (d) { return d !== dayIndex; });
            }
            return prev.concat([dayIndex]);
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
            let label = 'exceptions';
            if (removedCount === 1) {
                label = 'exception';
            }
            let weekUnit = 'weeks';
            if (nextWeeks === 1) {
                weekUnit = 'week';
            }
            setFeedback(`Removed ${removedCount} out-of-range ${label} beyond ${nextWeeks} ${weekUnit}.`);
        }
    }

    function handleStartDateChange(event) {
        const { value } = event.target;
        setDate(value);
        setScheduleErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next.exceptions;
            return next;
        });
        setEndDate(function (prev) {
            if (prev < value) {
                return value;
            }
            return prev;
        });
    }

    function formatHorizonText(weeks) {
        if (weeks === 1) {
            return '1 week';
        }
        return `${weeks} weeks`;
    }

    function handleAddException() {
        const horizonText = formatHorizonText(publishWeeks);
        const exceptionError = validateExceptionAddition({
            date,
            endDate,
            exceptions: draft.exceptions,
            horizonText,
            isValidRange: function (start, end) {
                return isExceptionWithinHorizon(start, end, today, lastDate);
            },
        });
        if (exceptionError) {
            setScheduleErrors({ exceptions: exceptionError });
            setError('');
            return;
        }
        changeDraft(Object.assign({}, draft, {
            exceptions: sortExceptions((draft.exceptions || []).concat([{ start: date, end: endDate }])),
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
        const validation = validateWeeklyDraft(draft, defaultLocation, defaultCampus);
        const { errors: nextErrors, sortedExceptions: sortedDraftExceptions } = validation;
        if (Object.keys(nextErrors).length) {
            setScheduleSubmitAttempt(function (count) { return count + 1; });
            setScheduleErrors(nextErrors);
            setError('');
            return;
        }
        setScheduleErrors({});
        setSubmittingSchedule(true);
        try {
            const result = await saveFacultySchedule(Object.assign({}, draft, {
                exceptions: sortedDraftExceptions,
            }));
            if (!result.ok) {
                const serverErrors = normalizeFieldErrors(result.fieldErrors);
                if (Object.keys(serverErrors).length) {
                    setScheduleSubmitAttempt(function (count) { return count + 1; });
                    setScheduleErrors(serverErrors);
                }
                else {
                    setError(result.error);
                }
                return;
            }
            const horizonText = formatHorizonText(publishWeeks);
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
        setScheduleErrors({});
        setActiveCopyDay(null);
        setCopyTargetDays([]);
        setFeedback('Draft discarded. Published schedule retained.');
    }

    let scheduleStateClass = '';
    let scheduleStateText = 'Published schedule';
    let unsavedStatusText = 'No unsaved changes';
    if (isDirty) {
        scheduleStateClass = 'dirty';
        scheduleStateText = 'Unsaved draft · retained during navigation';
        unsavedStatusText = 'Unsaved changes';
    }
    let saveButtonLabel = 'Save changes';
    if (submittingSchedule) {
        saveButtonLabel = 'Saving…';
    }

    return (
        <>
            <PageHead
                title="Availability manager"
                subtitle="Set weekly consultation hours, manage date exceptions, and add one-off availability."
            />
            <AvailabilityTabs>
                <button type="button" className="btn primary" onClick={oneOffAvailability.openAddModal}>+ Add availability</button>
                <span className={`schedule-state ${scheduleStateClass}`} role="status">
                    {scheduleStateText}
                </span>
            </AvailabilityTabs>
            <form onSubmit={handleSubmit} noValidate>
                {error && <div className="form-error" role="alert">{error}</div>}
                    <FormErrorSummary errors={scheduleErrors} submitAttempt={scheduleSubmitAttempt} />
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
                        onEndDateChange={function (event) {
                            setEndDate(event.target.value);
                            setScheduleErrors(function (prev) {
                                const next = Object.assign({}, prev);
                                delete next.exceptions;
                                return next;
                            });
                        }}
                        onAddException={handleAddException}
                        onRemoveException={handleRemoveException}
                    />
                </div>
                <div className="draft-controls">
                    <button className="btn primary" type="submit" disabled={submittingSchedule}>
                        {saveButtonLabel}
                    </button>
                    <button className="btn" type="button" disabled={!isDirty || submittingSchedule} onClick={handleDiscard}>
                        Discard draft
                    </button>
                    <span>{unsavedStatusText}</span>
                </div>
            </form>

            {oneOffAvailability.showAddModal && (
                <AddSlotModal
                    today={today}
                    slotForm={oneOffAvailability.slotForm}
                    slotError={oneOffAvailability.slotError}
                    slotErrors={oneOffAvailability.slotErrors}
                    submitAttempt={oneOffAvailability.slotSubmitAttempt}
                    submitting={oneOffAvailability.submittingSlot}
                    onChange={oneOffAvailability.changeSlot}
                    onSubmit={oneOffAvailability.saveOneOffSlot}
                    onClose={oneOffAvailability.closeAddModal}
                />
            )}
        </>
    );
}

export default AvailabilityPage;
