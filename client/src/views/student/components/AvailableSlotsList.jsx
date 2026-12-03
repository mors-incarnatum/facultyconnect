import { Link } from 'react-router-dom';
import { formatSlotLocation, modeLabel } from '../../../utils/presentation.js';
import { fmtLong, fmtRange } from '../../../utils/format.js';

export default function AvailableSlotsList({ slots, requestState, findClassConflict, canConsult = true }) {
    return (
        <div className="card">
            <h2 style={{ fontSize: 22, marginBottom: 12 }}>Available times</h2>
            {!canConsult && (
                <div className="notice" role="status" style={{ marginBottom: 12 }}>
                    This faculty member is not currently accepting general consultation requests.{' '}
                    <Link to="/student/courses">Review your term schedule</Link> to see whether you are enrolled in one of their courses.
                </div>
            )}
            {slots.length === 0 && <p className="muted">No open consultation times right now.</p>}
            {slots.map(function (s) {
                const conflict = typeof findClassConflict === 'function'
                    ? findClassConflict(s)
                    : null;
                return (
                    <div
                        key={s.id}
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 12,
                            padding: '12px 0',
                            borderTop: '1px solid var(--line)',
                        }}
                    >
                        <div>
                            <strong>{fmtLong(s.date)}</strong>
                            <div className="muted small">
                                {fmtRange(s.start, s.end)} · {modeLabel(s)}
                                {formatSlotLocation(s)
                                    ? ` · ${formatSlotLocation(s)}`
                                    : ''}
                            </div>
                            {conflict && (
                                <div className="class-conflict-note">
                                    Class conflict: {conflict.courseCode} ({conflict.section}) · {fmtRange(conflict.start, conflict.end)}
                                </div>
                            )}
                        </div>
                        {!canConsult
                        ? (
                            <span className="muted small">Not eligible to request</span>
                        )
                        : conflict
                                ? (
                            <span className="badge class-conflict-badge">Class conflict</span>
                        )
                                : (
                            <Link
                                className="btn sm"
                                to={`/student/request?slot=${s.id}`}
                                state={requestState}
                            >
                                Request
                            </Link>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
