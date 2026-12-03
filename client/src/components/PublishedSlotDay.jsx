import { Link } from 'react-router-dom';
import { useClockState } from '../hooks/useApp.js';
import { isFutureSlot } from '../utils/clock.js';
import StatusBadge from './StatusBadge.jsx';
import { AUTO_DECLINE_HOURS, formatSlotLocation, modeLabel } from '../utils/presentation.js';
import { fmtShort, fmtRange } from '../utils/format.js';

function PublishedSlotDay({ date, entries = [], referencedSlotIds }) {
    const { now } = useClockState();
    const reservedCount = entries.filter(function (entry) {
        return Boolean(entry.holder);
    }).length;

    return (
        <details className="published-day" name="published-slot-day">
            <summary>
                <span className="published-day-title">{fmtShort(date)}</span>
                <span className="published-day-counts">
                    {entries.length} {entries.length === 1
                        ? 'slot'
                        : 'slots'} · {entries.filter(function (entry) { return entry.requestOpen && !entry.holder; }).length} available · {reservedCount} reserved
                </span>
            </summary>
            <div className="published-day-slots">
                {entries.map(function ({ slot, holder, requestOpen }) {
                    const closedNote = !holder && isFutureSlot(slot, now) && !requestOpen
                        ? ` · Request window closed (within ${AUTO_DECLINE_HOURS} hours of start)`
                        : '';
                    return (
                        <div className="appt-row" key={slot.id}>
                            <div>
                                <strong>{fmtRange(slot.start, slot.end)}</strong>
                                <span className="meta">
                                    {modeLabel(slot)} · {formatSlotLocation(slot)}{closedNote}
                                </span>
                            </div>
                            <StatusBadge status={(holder && holder.status) || (requestOpen
                                ? 'available'
                                : 'closed')} />
                            <div className="slot-actions">
                                {holder
                                    ? (
                                    <Link className="btn" to={`/faculty/consultations/${holder.id}`}>
                                        View appointment
                                    </Link>
                                )
                                    : referencedSlotIds?.has(slot.id)
                                        ? (
                                    <span className="muted small">History retained</span>
                                )
                                        : (
                                    <>
                                        <Link className="btn" to={`/faculty/availability/${slot.id}/edit`}>Edit</Link>
                                        <Link className="btn" to={`/faculty/availability/${slot.id}/remove`}>Remove</Link>
                                    </>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </details>
    );
}

export default PublishedSlotDay;
