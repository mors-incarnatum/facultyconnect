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
                let conflict = null;
                if (typeof findClassConflict === 'function') {
                    conflict = findClassConflict(s);
                }
                const formattedLocation = formatSlotLocation(s);
                let locationSuffix = '';
                if (formattedLocation) {
                    locationSuffix = ` · ${formattedLocation}`;
                }
                let actionControl;
                if (!canConsult) {
                    actionControl = <span className="muted small">Not eligible to request</span>;
                } else if (conflict) {
                    actionControl = <span className="badge class-conflict-badge">Class conflict</span>;
                } else {
                    actionControl = (
                        <Link
                            className="btn sm"
                            to={`/student/request?slot=${s.id}`}
                            state={requestState}
                        >
                            Request
                        </Link>
                    );
                }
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
                                {locationSuffix}
                            </div>
                            {conflict && (
                                <div className="class-conflict-note">
                                    Class conflict: {conflict.courseCode} ({conflict.section}) · {fmtRange(conflict.start, conflict.end)}
                                </div>
                            )}
                        </div>
                        {actionControl}
                    </div>
                );
            })}
        </div>
    );
}
