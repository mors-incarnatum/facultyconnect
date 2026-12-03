import Avatar from '../../../components/Avatar.jsx';
import StatusBadge from '../../../components/StatusBadge.jsx';
import { fmtMonthDay, fmtRange } from '../../../utils/format.js';

const FALLBACK_FACULTY = { name: 'Faculty member' };

export default function AppointmentListItem({ appointment, selected, onSelect }) {
    const faculty = appointment.faculty || FALLBACK_FACULTY;
    const slot = appointment.slot;
    const scheduleText = slot
        ? `${fmtMonthDay(slot.date)} · ${fmtRange(slot.start, slot.end)}`
        : 'Schedule unavailable';

    return (
        <button
            type="button"
            className={`appt-row ${selected
                ? 'selected'
                : ''}`}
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
