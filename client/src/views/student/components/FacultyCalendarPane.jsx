import WeekCalendar from '../../../components/WeekCalendar.jsx';
import { fmtShort, fmtTime } from '../../../utils/format.js';
import { ViewModeToggle } from './FacultySearchControls.jsx';

export default function FacultyCalendarPane({
    results,
    userId,
    selSlot,
    sameTime,
    upNext,
    onSelectView,
    onPickSlots,
    onPickSlot,
}) {
    return (
        <>
            <WeekCalendar
                className="availability-calendar"
                viewActions={<ViewModeToggle view="calendar" onSelectView={onSelectView} />}
                facultyIds={results.map(function (f) { return f.id; })}
                studentId={userId}
                pickedSlotId={selSlot
                    ? selSlot.id
                    : undefined}
                onPick={onPickSlots}
            />
            {sameTime.length > 1 && (
                <div className="card tint" style={{ marginTop: 16 }}>
                    <strong>Available at the same time</strong>
                    <div className="btn-row" style={{ marginTop: 10 }}>
                        {sameTime.map(function (s) {
                            const match = results.find(function (f) {
                                return f.id === s.facultyId;
                            });
                            return (
                                <button
                                    key={s.id}
                                    type="button"
                                    className="btn sm"
                                    onClick={function () { onPickSlot(s); }}
                                >
                                    {match
                                        ? match.name
                                        : 'Faculty'}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <details className="calendar-coming-up">
                <summary>Coming up</summary>
                <div className="next-week">
                    {upNext.length
                    ? (
                        upNext.map(function ({ s, f }) {
                            const shortName = (f.name || '').replace(/^(Dr\.|Prof\.)\s*/, '');
                            return (
                                <button
                                    key={s.id}
                                    type="button"
                                    className="link-btn"
                                    style={{ marginRight: 16 }}
                                    onClick={function () { onPickSlot(s); }}
                                >
                                    {shortName} · {fmtShort(s.date)} · {fmtTime(s.start)}
                                </button>
                            );
                        })
                    )
                    : (
                        <span className="muted">No open times for this search.</span>
                    )}
                </div>
            </details>
        </>
    );
}
