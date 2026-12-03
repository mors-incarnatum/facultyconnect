import Avatar from '../../../components/Avatar.jsx';
import StatusBadge from '../../../components/StatusBadge.jsx';
import { fmtMonthDay, fmtRange } from '../../../utils/format.js';

const FALLBACK_FACULTY = { name: 'Faculty member' };

export default function AppointmentListItem({ appointment, selected, onSelect }) {
    const faculty = appointment.faculty || FALLBACK_FACULTY;
    const slot = appointment.slot;
    let scheduleText = 'Schedule unavailable';
    if (slot) {
        scheduleText = `${fmtMonthDay(slot.date)} · ${fmtRange(slot.start, slot.end)}`;
    }
    let rowClass = 'appt-row ';
    if (selected) {
        rowClass = 'appt-row selected';
    }

    return (
        <button
            type="button"
            className={rowClass}
            onClick={function () { onSelect(appointment.id); }}
            aria-pressed={selected}
        >
            <span style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                <Avatar person={faculty} size="sm" />
                <span style={{ minWidth: 0 }}>
                    <strong>{faculty.name || 'Faculty member'}</strong>
                    <span className="meta">
                        {scheduleText} · {appointment.subject}
                    </span>
                </span>
            </span>
            <span><StatusBadge status={appointment.status} /></span>
        </button>
    );
}
