import { Link } from 'react-router-dom';
import { useClockState } from '../hooks/useApp.js';
import { isFutureSlot } from '../utils/clock.js';
import StatusBadge from './StatusBadge.jsx';
import { AUTO_DECLINE_HOURS, formatSlotLocation, modeLabel } from '../utils/presentation.js';
import { fmtShort, fmtRange } from '../utils/format.js';

function isRequestWindowClosed({ holder, slot, now, requestOpen }) {
    if (holder || requestOpen) {
        return false;
    }
    return isFutureSlot(slot, now);
}

function PublishedSlotDay({ date, entries = [], referencedSlotIds }) {
    const { now } = useClockState();
    const reservedCount = entries.filter(function (entry) {
        return Boolean(entry.holder);
    }).length;
    let slotWord = 'slots';
    if (entries.length === 1) {
        slotWord = 'slot';
    }

    return (
        <details className="published-day" name="published-slot-day">
            <summary>
                <span className="published-day-title">{fmtShort(date)}</span>
                <span className="published-day-counts">
                    {entries.length} {slotWord} · {entries.filter(function (entry) { return entry.requestOpen && !entry.holder; }).length} available · {reservedCount} reserved
                </span>
            </summary>
            <div className="published-day-slots">
                {entries.map(function ({ slot, holder, requestOpen }) {
                    let closedNote = '';
                    if (isRequestWindowClosed({ holder, slot, now, requestOpen })) {
                        closedNote = ` · Request window closed (within ${AUTO_DECLINE_HOURS} hours of start)`;
                    }
                    let openStatus = 'closed';
                    if (requestOpen) {
                        openStatus = 'available';
                    }
                    const badgeStatus = (holder && holder.status) || openStatus;

                    let slotActions = (
                        <>
                            <Link className="btn" to={`/faculty/availability/${slot.id}/edit`}>Edit</Link>
                            <Link className="btn" to={`/faculty/availability/${slot.id}/remove`}>Remove</Link>
                        </>
                    );
                    if (holder) {
                        slotActions = (
                            <Link className="btn" to={`/faculty/consultations/${holder.id}`}>
                                View appointment
                            </Link>
                        );
                    } else if (referencedSlotIds?.has(slot.id)) {
                        slotActions = <span className="muted small">History retained</span>;
                    }

                    return (
                        <div className="appt-row" key={slot.id}>
                            <div>
                                <strong>{fmtRange(slot.start, slot.end)}</strong>
                                <span className="meta">
                                    {modeLabel(slot)} · {formatSlotLocation(slot)}{closedNote}
                                </span>
                            </div>
                            <StatusBadge status={badgeStatus} />
                            <div className="slot-actions">
                                {slotActions}
                            </div>
                        </div>
                    );
                })}
            </div>
        </details>
    );
}

export default PublishedSlotDay;
