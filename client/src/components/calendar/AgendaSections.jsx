import { addDays, fmtShort } from '../../utils/format.js';
import AgendaDayView from './AgendaDayView.jsx';
import AgendaAllDaysView from './AgendaAllDaysView.jsx';
import CalendarClass from './CalendarClass.jsx';

export function AgendaModeBar({ displayMode, onDisplayModeChange, sortBy, agendaCount, weekStart, onWeekNav, onJumpThisWeek }) {
    let timeWord = 'times';
    if (agendaCount === 1) {
        timeWord = 'time';
    }
    let leftContent = (
        <span className="muted small" style={{ fontWeight: 600 }}>
            Showing {agendaCount} available {timeWord}
        </span>
    );
    if (displayMode === 'day' && sortBy === 'date') {
        leftContent = (
            <div className="week-nav" style={{ gap: 6 }}>
                <button type="button" aria-label="Previous week" onClick={function () { onWeekNav(-1); }}>‹</button>
                <button type="button" onClick={onJumpThisWeek}>This week</button>
                <button type="button" aria-label="Next week" onClick={function () { onWeekNav(1); }}>›</button>
                <span className="muted small" style={{ marginLeft: 8, fontWeight: 600 }}>
                    {fmtShort(weekStart)} – {fmtShort(addDays(weekStart, 6))}
                </span>
            </div>
        );
    }

    return (
        <div className="agenda-view-mode-bar">
            {leftContent}
            <div className="toggle sm auto" role="group" aria-label="Display style">
                <button type="button" aria-pressed={displayMode === 'day'} onClick={function () { onDisplayModeChange('day'); }}
                    title="Single day view (zero scrolling)">Day by day</button>
                <button type="button" aria-pressed={displayMode === 'all'} onClick={function () { onDisplayModeChange('all'); }}
                    title="View all days in list">All days</button>
            </div>
        </div>
    );
}

export function EnrolledClassesSection({ classDays, classMeetingsByDay, formatDate }) {
    if (!classDays.length) return null;
    return (
        <section className="agenda-class-list" aria-label="Enrolled classes this week">
            <h3>Enrolled classes this week</h3>
            <div className="agenda-class-days">
                {classDays.map(function (date) {
                    return <div className="agenda-class-day" key={date}>
                        <h4>{formatDate(date)}</h4>
                        {classMeetingsByDay.get(date).map(function ({ key, section, meeting }) {
                            return <CalendarClass key={key} section={section} meeting={meeting} />;
                        })}
                    </div>;
                })}
            </div>
        </section>
    );
}

export function AgendaResults({ displayMode, dayProps, allDaysProps }) {
    if (displayMode === 'day') {
        return <AgendaDayView {...dayProps} />;
    }
    return <AgendaAllDaysView {...allDaysProps} />;
}

export function EmptyAgendaState({ agendaLength, openLength, isFiltered, onClearFilters }) {
    if (agendaLength) return null;
    let emptyMessage = 'No available times for the current faculty search.';
    if (openLength) {
        emptyMessage = 'Try adjusting your date scope, faculty, or time of day filter.';
    }
    return (
        <div className="card empty" style={{ marginTop: 16 }}>
            <h3>No available times match your filters</h3>
            <p className="muted">{emptyMessage}</p>
            {isFiltered && <div className="btn-row" style={{ justifyContent: 'center' }}>
                <button type="button" className="btn sm" onClick={onClearFilters}>Clear all filters</button>
            </div>}
        </div>
    );
}
