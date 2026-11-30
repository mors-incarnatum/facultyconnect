import Field from '../../../components/Field.jsx';
import { CAMPUS_OPTIONS, intervalsOf } from '../../../utils/presentation.js';
import CopyHoursDrawer from './CopyHoursDrawer.jsx';

const WEEK_OPTIONS = [
    { value: 1, label: '1 week' },
    { value: 2, label: '2 weeks' },
    { value: 3, label: '3 weeks' },
    { value: 4, label: '4 weeks (1 month · default)' },
    { value: 6, label: '6 weeks' },
    { value: 8, label: '8 weeks (half term)' },
    { value: 12, label: '12 weeks (full term / semester)' },
    { value: 16, label: '16 weeks' },
];

function IntervalRow({
    row,
    dayIndex,
    interval,
    intervalIndex,
    totalIntervals,
    defaultLocation,
    defaultCampus,
    isCopyingThisDay,
    onIntervalChange,
    onAddInterval,
    onRemoveInterval,
    onToggleCopyDrawer,
}) {
    const locationValue = interval.location !== undefined
        ? interval.location
        : (row.location || defaultLocation || '');
    const campusValue = interval.campus || row.campus || defaultCampus || 'Manila';

    return (
        <div className="schedule-interval">
            {['start', 'end'].map(function (name) {
                return (
                    <Field
                        key={name}
                        name={name}
                        label={`${row.day} ${name} ${intervalIndex + 1}`}
                        className="time-field"
                        type="time"
                        disabled={!row.enabled}
                        required={row.enabled}
                        value={interval[name]}
                        onChange={function (event) {
                            onIntervalChange(dayIndex, intervalIndex, event);
                        }}
                    />
                );
            })}
            <Field
                name="location"
                label={`${row.day} location ${intervalIndex + 1}`}
                className="location-field"
                type="text"
                placeholder="e.g. MH204 or TF102"
                maxLength={120}
                disabled={!row.enabled}
                required={row.enabled}
                value={locationValue}
                onChange={function (event) {
                    onIntervalChange(dayIndex, intervalIndex, event);
                }}
            />
            <Field
                name="campus"
                label={`${row.day} campus ${intervalIndex + 1}`}
                className="campus-field"
                as="select"
                disabled={!row.enabled}
                value={campusValue}
                onChange={function (event) {
                    onIntervalChange(dayIndex, intervalIndex, event);
                }}
            >
                {CAMPUS_OPTIONS.map(function (campus) {
                    return <option key={campus} value={campus}>{campus}</option>;
                })}
            </Field>
            <div className="interval-actions">
                {intervalIndex === 0 ? (
                    <>
                        <button
                            type="button"
                            className="btn interval-add"
                            aria-label={`Add ${row.day} interval`}
                            disabled={!row.enabled || totalIntervals >= 12}
                            onClick={onAddInterval}
                        >
                            + Interval
                        </button>
                        <button
                            type="button"
                            className={`btn copy-btn ${isCopyingThisDay ? 'active' : ''}`}
                            aria-label={`Copy ${row.day} hours to other days`}
                            aria-expanded={isCopyingThisDay}
                            disabled={!row.enabled}
                            title={`Copy ${row.day} hours to other days`}
                            onClick={onToggleCopyDrawer}
                        >
                            Copy to...
                        </button>
                    </>
                ) : (
                    <button
                        type="button"
                        className="btn interval-remove"
                        disabled={!row.enabled || totalIntervals === 1}
                        aria-label={`Remove ${row.day} interval ${intervalIndex + 1}`}
                        onClick={onRemoveInterval}
                    >
                        Remove
                    </button>
                )}
            </div>
        </div>
    );
}

const SCHEDULE_GROUPS = [
    { id: 'MH', title: 'MH · Monday & Thursday', days: ['Monday', 'Thursday'] },
    { id: 'TF', title: 'TF · Tuesday & Friday', days: ['Tuesday', 'Friday'] },
    { id: 'W', title: 'W · Wednesday', days: ['Wednesday'] },
];

function groupCampuses(rows) {
    const set = new Set();
    for (const item of rows) {
        if (!item.row.enabled) {
            continue;
        }
        for (const interval of intervalsOf(item.row)) {
            if (interval.campus) {
                set.add(interval.campus);
            }
        }
    }
    return Array.from(set).join(' / ');
}

export default function WeeklyScheduleEditor({
    draft,
    defaultLocation,
    defaultCampus,
    publishWeeks,
    activeCopyDay,
    copyTargetDays,
    onUpdateDay,
    onIntervalChange,
    onToggleCopyDrawer,
    onToggleCopyTarget,
    onApplyCopy,
    onCancelCopy,
    onWeeksChange,
}) {
    const horizonText = publishWeeks === 1 ? '1 week' : `${publishWeeks} weeks`;
    const dayIndexByName = new Map();
    draft.weekly.forEach(function (row, idx) {
        dayIndexByName.set(row.day, idx);
    });

    const groupedRows = SCHEDULE_GROUPS.map(function (group) {
        const items = group.days
            .filter(function (day) { return dayIndexByName.has(day); })
            .map(function (day) {
                const dayIndex = dayIndexByName.get(day);
                return { row: draft.weekly[dayIndex], dayIndex: dayIndex };
            });
        return Object.assign({}, group, { items: items, campuses: groupCampuses(items) });
    }).filter(function (group) {
        return group.items.length > 0;
    });

    return (
        <section className="card recurring-hours" id="weekly" tabIndex={-1}>
            <h2>Weekly recurring hours</h2>
            <p className="muted small schedule-help">
                MH (Monday &amp; Thursday) · TF (Tuesday &amp; Friday) · W (Wednesday) · 30-minute consultations · Up to 12 intervals per day · Publishing {horizonText}
            </p>
            {groupedRows.map(function (group) {
                return (
                    <div className="schedule-group" key={group.id}>
                        <div className="schedule-group-head">
                            <h3>{group.title}</h3>
                            {group.campuses && <span className="profile-tag">{group.campuses}</span>}
                        </div>
                        {group.items.map(function ({ row, dayIndex }) {
                            const intervals = intervalsOf(row);
                            const isCopyingThisDay = activeCopyDay === dayIndex;
                            return (
                                <div className="schedule-day" role="group" aria-label={`${row.day} hours`} key={row.day}>
                                    <span className="schedule-day-label">{row.day}</span>
                                    <button
                                        className={`btn day-toggle ${row.enabled ? 'primary' : ''}`}
                                        type="button"
                                        aria-label={`${row.day} availability`}
                                        aria-pressed={row.enabled}
                                        onClick={function () { onUpdateDay(dayIndex, { enabled: !row.enabled }); }}
                                    >
                                        {row.enabled ? '● On' : '○ Off'}
                                    </button>
                                    <div className="schedule-intervals">
                                        {intervals.map(function (interval, intervalIndex) {
                                            return (
                                                <IntervalRow
                                                    key={`${row.day}-${intervalIndex}`}
                                                    row={row}
                                                    dayIndex={dayIndex}
                                                    interval={interval}
                                                    intervalIndex={intervalIndex}
                                                    totalIntervals={intervals.length}
                                                    defaultLocation={defaultLocation}
                                                    defaultCampus={defaultCampus}
                                                    isCopyingThisDay={isCopyingThisDay}
                                                    onIntervalChange={onIntervalChange}
                                                    onAddInterval={function () {
                                                        const last = intervals[intervals.length - 1];
                                                        const inheritedLoc = (last && last.location) || row.location || defaultLocation || '';
                                                        const inheritedCampus = (last && last.campus) || row.campus || defaultCampus || 'Manila';
                                                        onUpdateDay(dayIndex, {
                                                            intervals: intervals.concat([{ start: '15:00', end: '16:00', location: inheritedLoc, campus: inheritedCampus }]),
                                                        });
                                                    }}
                                                    onRemoveInterval={function () {
                                                        onUpdateDay(dayIndex, {
                                                            intervals: intervals.filter(function (_, idx) {
                                                                return idx !== intervalIndex;
                                                            }),
                                                        });
                                                    }}
                                                    onToggleCopyDrawer={function () {
                                                        onToggleCopyDrawer(isCopyingThisDay ? null : dayIndex);
                                                    }}
                                                />
                                            );
                                        })}
                                        {isCopyingThisDay && (
                                            <CopyHoursDrawer
                                                weekly={draft.weekly}
                                                sourceDayIndex={dayIndex}
                                                sourceDayName={row.day}
                                                copyTargetDays={copyTargetDays}
                                                onToggleTarget={onToggleCopyTarget}
                                                onApply={onApplyCopy}
                                                onCancel={onCancelCopy}
                                            />
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                );
            })}
            <div className="field-row">
                <Field
                    id="weeks"
                    label="Publish schedule for"
                    as="select"
                    value={draft.weeks || 4}
                    onChange={onWeeksChange}
                >
                    {WEEK_OPTIONS.map(function (option) {
                        return <option key={option.value} value={option.value}>{option.label}</option>;
                    })}
                </Field>
            </div>
            <div className="schedule-protection muted small">
                <strong>Occupied slots stay protected</strong>
                <p>
                    Pending, confirmed, and historical appointment slots stay unchanged, including within blocked date ranges. Exceptions remove only unreferenced times in the next {horizonText}.
                </p>
            </div>
        </section>
    );
}
