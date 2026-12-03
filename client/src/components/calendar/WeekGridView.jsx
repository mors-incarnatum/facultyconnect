import { Link } from 'react-router-dom';
import { addDays, addMinutes, fmtDayHeader, fmtRange, fmtShort, fmtTime } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import { PERIODS, shortFacultyName } from '../../utils/calendarAgenda.js';
import CalendarClass from './CalendarClass.jsx';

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
    classMeetingsByDay,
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
    const classCounts = { morning: 0, afternoon: 0 };
    days.forEach(function (day) {
        classMeetingsByDay?.get(day)?.forEach(function ({ meeting }) {
            if (meeting.start < '12:00') classCounts.morning += 1;
            if (meeting.end > '12:00') classCounts.afternoon += 1;
        });
    });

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
                                {key === 'morning' ? 'Morning' : 'Afternoon'} ({(periodCounts[key] || 0) + classCounts[key]})
                            </button>
                        );
                    })}
                </div>
            </div>
            {activePeriodCount === 0 && classCounts[period] === 0 && (
                <p className="notice" role="status">
                    {!openCount
                        ? 'No available times for the current faculty search.'
                        : `No available times in this period. ${otherPeriodCount} available in the other period this week. Use Next available time or Agenda to see more.`}
                </p>
            )}
            <div className="cal-scroll">
                <div className={`calendar-days ${includeWeekend ? 'full-week' : ''}`.trim()} role="group" aria-label="Weekly calendar">
                    {days.map(function (day) {
                        const events = (classMeetingsByDay?.get(day) || []).filter(function ({ meeting }) {
                            return period === 'morning' ? meeting.start < '12:00' : meeting.end > '12:00';
                        }).map(function (entry) {
                            return { ...entry, start: entry.meeting.start };
                        });
                        times.forEach(function (time) {
                            const items = cells[`${day}|${time}`];
                            if (items?.length) events.push({ key: time, start: time, items });
                        });
                        events.sort(function (a, b) { return a.start.localeCompare(b.start); });
                        return (
                            <section className="calendar-day" key={day} aria-label={fmtDayHeader(day)}>
                                <h4 className={`calendar-day-heading ${day === today ? 'today' : ''}`.trim()}>
                                    {fmtDayHeader(day)}
                                </h4>
                                <p className="calendar-period-label">{period === 'morning' ? 'Morning' : 'Afternoon'}</p>
                                {events.map(function ({ key, items, section, meeting }) {
                                    if (meeting) return <CalendarClass key={key} section={section} meeting={meeting} />;
                                    return (
                                        <div className="calendar-slot" key={key}>
                                            <WeekGridCell
                                                day={day}
                                                items={items}
                                                pickedSlotId={pickedSlotId}
                                                getFaculty={getFaculty}
                                                findClassConflict={findClassConflict}
                                                onPick={onPick}
                                            />
                                        </div>
                                    );
                                })}
                                {!events.length && <p className="muted small calendar-empty">No times in this period</p>}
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
