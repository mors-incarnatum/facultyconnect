import { Link } from 'react-router-dom';
import { addDays, addMinutes, fmtDayHeader, fmtRange, fmtShort, fmtTime } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import { deriveWeekGrid, PERIODS, shortFacultyName } from '../../utils/calendarAgenda.js';
import CalendarClass from './CalendarClass.jsx';

function renderOwnCell(own, getFaculty) {
    const faculty = getFaculty(own.slot.facultyId);
    return (
        <Link to={`/student/appointments?id=${own.appt.id}`} className={`cal-item own ${own.appt.status}`}>
            {shortFacultyName(faculty)}
            <br />
            {fmtTime(own.slot.start, false)} · {own.appt.status === 'confirmed'
                ? 'Confirmed'
                : 'Pending'}
        </Link>
    );
}

function renderOpenCell({ day, open, pickedSlotId, getFaculty, findClassConflict, onPick }) {
    const first = open[0].slot;
    const picked = open.some(function (item) {
        return item.slot.id === pickedSlotId;
    });
    const facultyNames = Array.from(new Set(open.map(function (item) {
        return shortFacultyName(getFaculty(item.slot.facultyId));
    })));
    const conflict = typeof findClassConflict === 'function'
        ? findClassConflict(first)
        : null;
    const singleLocation = open.length === 1
        ? formatSlotLocation(first)
        : '';
    return (
        <button
            type="button"
            className={`cal-item ${picked
                ? 'picked'
                : ''} ${conflict
                ? 'class-conflict'
                : ''}`.trim()}
            aria-pressed={picked}
            aria-label={`${facultyNames.join(', ')} available ${day} ${fmtTime(first.start)}${conflict
                ? ` (conflicts with ${conflict.courseCode} ${conflict.section})`
                : ''}`}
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

function WeekGridCell({ day, items, pickedSlotId, getFaculty, findClassConflict, onPick }) {
    if (!items || !items.length) return null;

    const own = items.find(function (item) {
        return item.type === 'own';
    });
    if (own) return renderOwnCell(own, getFaculty);

    const open = items.filter(function (item) {
        return item.type === 'open';
    });
    if (open.length) {
        return renderOpenCell({ day, open, pickedSlotId, getFaculty, findClassConflict, onPick });
    }
    return (
        <div className="cal-item reserved static">
            Reserved<br />{fmtTime(items[0].slot.start, false)} · Not bookable
        </div>
    );
}

function WeekHeading({ title, weekStart, includeWeekend, onPrevWeek, onThisWeek, onNextWeek }) {
    const weekEnd = addDays(weekStart, includeWeekend ? 6 : 4);
    return (
        <div className="week-head">
            <h3>{title || `${fmtShort(weekStart)} – ${fmtShort(weekEnd)}`}</h3>
            <div className="week-nav">
                <button type="button" aria-label="Previous week" onClick={onPrevWeek}>‹</button>
                <button type="button" onClick={onThisWeek}>This week</button>
                <button type="button" aria-label="Next week" onClick={onNextWeek}>›</button>
            </div>
        </div>
    );
}

function WeekPeriodControls({ title, weekStart, period, periodCounts, classCounts, onPeriodChange }) {
    const weekRange = `${fmtShort(weekStart)} – ${fmtShort(addDays(weekStart, 4))}`;
    return (
        <div className="week-period">
            <span>{title ? `${weekRange} · ` : ''}{PERIODS[period].label}</span>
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
    );
}

function PeriodNotice({ activePeriodCount, classCount, openCount, otherPeriodCount }) {
    if (activePeriodCount !== 0 || classCount !== 0) return null;
    return (
        <p className="notice" role="status">
            {!openCount
                ? 'No available times for the current faculty search.'
                : `No available times in this period. ${otherPeriodCount} available in the other period this week. Use Next available time or Agenda to see more.`}
        </p>
    );
}

function WeekDayColumn({ day, today, period, events, pickedSlotId, getFaculty, findClassConflict, onPick }) {
    return (
        <section className="calendar-day" aria-label={fmtDayHeader(day)}>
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
}

function WeekCalendar({ columns, includeWeekend, today, period, pickedSlotId, getFaculty, findClassConflict, onPick }) {
    return (
        <div className="cal-scroll">
            <div className={`calendar-days ${includeWeekend ? 'full-week' : ''}`.trim()} role="group" aria-label="Weekly calendar">
                {columns.map(function ({ day, events }) {
                    return (
                        <WeekDayColumn
                            key={day}
                            day={day}
                            today={today}
                            period={period}
                            events={events}
                            pickedSlotId={pickedSlotId}
                            getFaculty={getFaculty}
                            findClassConflict={findClassConflict}
                            onPick={onPick}
                        />
                    );
                })}
            </div>
        </div>
    );
}

function WeekendToggle({ includeWeekend, onToggleWeekend }) {
    return (
        <button
            type="button"
            className="link-btn weekend-toggle"
            aria-pressed={includeWeekend}
            onClick={onToggleWeekend}
        >
            {includeWeekend ? 'Show weekdays only' : 'Include weekend'}
        </button>
    );
}

export default function WeekGridView(props) {
    const {
        title, today, weekStart, days, times, cells, period, periodCounts, openCount,
        includeWeekend, pickedSlotId, getFaculty, findClassConflict, classMeetingsByDay,
        onPrevWeek, onThisWeek, onNextWeek, onPeriodChange, onToggleWeekend, onPick,
    } = props;
    const activePeriodCount = periodCounts[period] || 0;
    const otherPeriod = period === 'morning' ? 'afternoon' : 'morning';
    const otherPeriodCount = periodCounts[otherPeriod] || 0;
    const { columns, classCounts } = deriveWeekGrid({ days, times, cells, classMeetingsByDay, period });

    return (
        <>
            <WeekHeading
                title={title}
                weekStart={weekStart}
                includeWeekend={includeWeekend}
                onPrevWeek={onPrevWeek}
                onThisWeek={onThisWeek}
                onNextWeek={onNextWeek}
            />
            <WeekPeriodControls
                title={title}
                weekStart={weekStart}
                period={period}
                periodCounts={periodCounts}
                classCounts={classCounts}
                onPeriodChange={onPeriodChange}
            />
            <PeriodNotice
                activePeriodCount={activePeriodCount}
                classCount={classCounts[period]}
                openCount={openCount}
                otherPeriodCount={otherPeriodCount}
            />
            <WeekCalendar
                columns={columns}
                includeWeekend={includeWeekend}
                today={today}
                period={period}
                pickedSlotId={pickedSlotId}
                getFaculty={getFaculty}
                findClassConflict={findClassConflict}
                onPick={onPick}
            />
            <WeekendToggle includeWeekend={includeWeekend} onToggleWeekend={onToggleWeekend} />
        </>
    );
}
