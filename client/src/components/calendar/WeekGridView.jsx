import { Link } from 'react-router-dom';
import { addDays, addMinutes, fmtDayHeader, fmtRange, fmtShort, fmtTime } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import { PERIODS, shortFacultyName } from '../../utils/calendarAgenda.js';

function WeekGridCell({ day, items, pickedSlotId, getFaculty, findClassConflict, onPick }) {
    if (!items || !items.length) {
        return null;
    }
    const own = items.find(function (item) {
        return item.type === 'own';
    });
    if (own) {
        const faculty = getFaculty(own.slot.facultyId);
        return (
            <Link to={`/student/appointments?id=${own.appt.id}`} className={`cal-item own ${own.appt.status}`}>
                {shortFacultyName(faculty)}
                <br />
                {fmtTime(own.slot.start, false)} · {own.appt.status === 'confirmed' ? 'Confirmed' : 'Pending'}
            </Link>
        );
    }
    const open = items.filter(function (item) {
        return item.type === 'open';
    });
    if (open.length) {
        const first = open[0].slot;
        const picked = open.some(function (item) {
            return item.slot.id === pickedSlotId;
        });
        const facultyNames = Array.from(new Set(open.map(function (item) {
            return shortFacultyName(getFaculty(item.slot.facultyId));
        })));
        const conflict = typeof findClassConflict === 'function' ? findClassConflict(first) : null;
        const singleLocation = open.length === 1 ? formatSlotLocation(first) : '';
        return (
            <button
                type="button"
                className={`cal-item ${picked ? 'picked' : ''} ${conflict ? 'class-conflict' : ''}`.trim()}
                aria-pressed={picked}
                aria-label={`${facultyNames.join(', ')} available ${day} ${fmtTime(first.start)}${conflict ? ` (conflicts with ${conflict.courseCode} ${conflict.section})` : ''}`}
                onClick={function () {
                    onPick(open.map(function (item) { return item.slot; }));
                }}
            >
                {picked && <span aria-hidden="true">✓ </span>}
                {fmtRange(first.start, addMinutes(first.start, 30))}
                {open.length > 1 && <span className="slot-faculty-count">{open.length} faculty available</span>}
                <span className="slot-faculty-names">{facultyNames.join(', ')}</span>
                {singleLocation && <span className="slot-location-tag">{singleLocation}</span>}
                {conflict && (
                    <span className="slot-conflict-tag">
                        Conflicts with {conflict.courseCode} {conflict.section}
                    </span>
                )}
            </button>
        );
    }
    return (
        <div className="cal-item reserved static">
            Reserved<br />{fmtTime(items[0].slot.start, false)} · Not bookable
        </div>
    );
}

export default function WeekGridView({
    title,
    today,
    weekStart,
    days,
    times,
    cells,
    period,
    periodCounts,
    openCount,
    includeWeekend,
    pickedSlotId,
    getFaculty,
    findClassConflict,
    onPrevWeek,
    onThisWeek,
    onNextWeek,
    onPeriodChange,
    onToggleWeekend,
    onPick,
}) {
    const activePeriodCount = periodCounts[period] || 0;
    const otherPeriod = period === 'morning' ? 'afternoon' : 'morning';
    const otherPeriodCount = periodCounts[otherPeriod] || 0;

    return (
        <>
            <div className="week-head">
                <h3>{title || `${fmtShort(weekStart)} – ${fmtShort(addDays(weekStart, includeWeekend ? 6 : 4))}`}</h3>
                <div className="week-nav">
                    <button type="button" aria-label="Previous week" onClick={onPrevWeek}>‹</button>
                    <button type="button" onClick={onThisWeek}>This week</button>
                    <button type="button" aria-label="Next week" onClick={onNextWeek}>›</button>
                </div>
            </div>
            <div className="week-period">
                <span>
                    {title ? `${fmtShort(weekStart)} – ${fmtShort(addDays(weekStart, includeWeekend ? 6 : 4))} · ` : ''}
                    {PERIODS[period].label}
                </span>
                <div className="period-toggle" role="group" aria-label="Time of day">
                    {Object.keys(PERIODS).map(function (key) {
                        return (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={period === key}
                                onClick={function () { onPeriodChange(key); }}
                            >
                                {key === 'morning' ? 'Morning' : 'Afternoon'} ({periodCounts[key] || 0})
                            </button>
                        );
                    })}
                </div>
            </div>
            {activePeriodCount === 0 && (
                <p className="notice" role="status">
                    {!openCount
                        ? 'No available times for the current faculty search.'
                        : `No available times in this period. ${otherPeriodCount} available in the other period this week. Use Next available time or Agenda to see more.`}
                </p>
            )}
            <div className="cal-scroll">
                <div className={`calendar-days ${includeWeekend ? 'full-week' : ''}`.trim()} role="group" aria-label="Weekly availability">
                    {days.map(function (day) {
                        const dayTimes = times.filter(function (time) {
                            const entries = cells[`${day}|${time}`];
                            return Boolean(entries && entries.length);
                        });
                        return (
                            <section className="calendar-day" key={day} aria-label={fmtDayHeader(day)}>
                                <h4 className={`calendar-day-heading ${day === today ? 'today' : ''}`.trim()}>
                                    {fmtDayHeader(day)}
                                </h4>
                                <p className="calendar-period-label">{period === 'morning' ? 'Morning' : 'Afternoon'}</p>
                                {dayTimes.map(function (time) {
                                    return (
                                        <div className="calendar-slot" key={time}>
                                            <WeekGridCell
                                                day={day}
                                                items={cells[`${day}|${time}`]}
                                                pickedSlotId={pickedSlotId}
                                                getFaculty={getFaculty}
                                                findClassConflict={findClassConflict}
                                                onPick={onPick}
                                            />
                                        </div>
                                    );
                                })}
                                {!dayTimes.length && <p className="muted small calendar-empty">No times in this period</p>}
                            </section>
                        );
                    })}
                </div>
            </div>
            <button
                type="button"
                className="link-btn weekend-toggle"
                aria-pressed={includeWeekend}
                onClick={onToggleWeekend}
            >
                {includeWeekend ? 'Show weekdays only' : 'Include weekend'}
            </button>
        </>
    );
}
