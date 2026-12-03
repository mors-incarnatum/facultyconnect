import { addDays, weekStartOf } from '../utils/format.js';
import useWeekCalendarModel from '../hooks/useWeekCalendarModel.js';
import AgendaView from './calendar/AgendaView.jsx';
import WeekGridView from './calendar/WeekGridView.jsx';

function CalendarViewControls({ view, onViewChange, viewActions, recommendedSlots, onJumpNext }) {
    return (
        <div className="toolbar">
            <div className="calendar-view-controls">
                {viewActions}
                <div className="toggle" role="group" aria-label="Availability display">
                    {['calendar', 'agenda'].map(function (value) {
                        return (
                            <button key={value} type="button" aria-pressed={view === value}
                                onClick={function () { onViewChange(value); }}>
                                {value === 'agenda' ? 'Agenda' : 'Week grid'}
                            </button>
                        );
                    })}
                </div>
            </div>
            <button type="button" className="btn sm" disabled={!recommendedSlots.length} onClick={onJumpNext}>
                Next available time
            </button>
        </div>
    );
}

function CalendarLegend({ classMeetingsByDay }) {
    const hasClasses = Array.from(classMeetingsByDay.values()).some(function (meetings) { return meetings.length > 0; });
    return (
        <div className="legend">
            <span><i aria-hidden="true" style={{ background: 'var(--green-100)' }} />Available</span>
            <span><i aria-hidden="true" style={{ background: 'var(--confirmed-bg, var(--grey-bg))', border: '1px solid var(--line)' }} />Confirmed</span>
            <span><i aria-hidden="true" style={{ background: 'var(--amber-bg)' }} />Reserved / pending</span>
            <span><i aria-hidden="true" style={{ background: 'var(--red-bg, #fdecea)', border: '1px dashed var(--red, #b42318)' }} />Class conflict</span>
            {hasClasses && <span><i aria-hidden="true" className="calendar-class-swatch" />Enrolled class</span>}
        </div>
    );
}

export default function WeekCalendar({ facultyIds, bookableFacultyIds, studentId, enrolledSections, onPick, pickedSlotId, title, viewActions, className = '' }) {
    const model = useWeekCalendarModel({ facultyIds, bookableFacultyIds, studentId, enrolledSections, pickedSlotId, onPick });
    const { today, getFaculty, findClassConflict, weekStart, setWeekStart, view, setView,
        includeWeekend, setIncludeWeekend, period, setPeriod, selectedDate, setSelectedDate,
        openSlots, recommendedSlots, days, classMeetingsByDay, cells, periodCounts, times } = model;

    return (
        <div className={`card week ${className}`.trim()}>
            <CalendarViewControls view={view} onViewChange={setView} viewActions={viewActions}
                recommendedSlots={recommendedSlots} onJumpNext={model.handleJumpNext} />
            {view === 'agenda'
                ? <AgendaView today={today} weekStart={weekStart} selectedDate={selectedDate}
                    openSlots={openSlots} recommendedSlots={recommendedSlots} facultyIds={facultyIds}
                    pickedSlotId={pickedSlotId} getFaculty={getFaculty} onWeekStartChange={setWeekStart}
                    onSelectDate={setSelectedDate} onPick={onPick} classMeetingsByDay={classMeetingsByDay} />
                : <WeekGridView title={title} today={today} weekStart={weekStart} days={days} times={times}
                    cells={cells} period={period} periodCounts={periodCounts} openCount={openSlots.length}
                    includeWeekend={includeWeekend} pickedSlotId={pickedSlotId} getFaculty={getFaculty}
                    findClassConflict={findClassConflict} classMeetingsByDay={classMeetingsByDay}
                    onPrevWeek={function () { model.stepWeek(addDays(weekStart, -7)); }}
                    onThisWeek={function () { model.stepWeek(weekStartOf(today)); }}
                    onNextWeek={function () { model.stepWeek(addDays(weekStart, 7)); }}
                    onPeriodChange={setPeriod}
                    onToggleWeekend={function () { setIncludeWeekend(function (prev) { return !prev; }); }}
                    onPick={onPick} />}
            <CalendarLegend classMeetingsByDay={classMeetingsByDay} />
        </div>
    );
}
