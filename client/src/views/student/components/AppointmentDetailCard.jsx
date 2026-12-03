import { Link } from 'react-router-dom';
import Avatar from '../../../components/Avatar.jsx';
import AppointmentGuidance from '../../../components/AppointmentGuidance.jsx';
import StatusBadge from '../../../components/StatusBadge.jsx';
import { canManageAppointment, formatSlotLocation, modeLabel } from '../../../utils/presentation.js';
import { fmtLong, fmtTime } from '../../../utils/format.js';

const FALLBACK_FACULTY = { name: 'Faculty member' };

export default function AppointmentDetailCard({
    appointment,
    now,
    detailHeadingRef,
    onBackToList,
    onEditTopic,
    onCancelAppointment,
}) {
    const sel = appointment;
    const faculty = sel.faculty || FALLBACK_FACULTY;
    const slot = sel.slot;
    const rankDept = [faculty.rank, faculty.department].filter(Boolean).join(' · ');
    const manageable = Boolean(slot) && canManageAppointment(sel, slot, now);
    const hasDescription = Boolean(sel.description && sel.description.trim());
    const joinLocation = sel.status === 'confirmed'
        ? sel.joinLocation || ''
        : '';

    return (
        <aside className="card detail" aria-label="Appointment details">
            <StatusBadge status={sel.status} />
            <div className="appointment-faculty">
                <Avatar person={faculty} size="lg" />
                <div>
                    <h3 ref={detailHeadingRef} tabIndex={-1}>
                        {faculty.name || 'Faculty member'}
                        {faculty.pronouns && (
                            <span className="profile-pronouns" style={{ marginLeft: 6, fontSize: 11 }}>
                                {faculty.pronouns}
                            </span>
                        )}
                    </h3>
                    {rankDept && <div className="muted small">{rankDept}</div>}
                    {faculty.office && <div className="muted small">{faculty.office}</div>}
                </div>
            </div>
            <button type="button" className="link-btn mobile-details-back" onClick={onBackToList}>
                ← Back to appointment list
            </button>
            {slot
            ? (
                <>
                    <div className="day">{fmtLong(slot.date)}</div>
                    <div className="time">{fmtTime(slot.start)}–{fmtTime(slot.end)}</div>
                    <p className="muted">
                        {slot.mode === 'online'
                            ? formatSlotLocation(Object.assign({}, slot, { location: joinLocation }))
                            : `${modeLabel(slot)} · ${formatSlotLocation(slot)}`}
                    </p>
                    <AppointmentGuidance status={sel.status} autoDeclined={sel.autoDeclined} slot={slot} />
                </>
            )
            : (
                <p className="muted">Schedule details are unavailable for this appointment.</p>
            )}
            <hr className="divider" />
            {sel.consultationType && (
                <p className="muted small" style={{ marginTop: 0 }}>
                    {sel.consultationType === 'course-specific'
                        ? 'Course-specific consultation'
                        : 'General consultation'}
                </p>
            )}
            <strong>{sel.subject}{sel.topic
                ? ` · ${sel.topic}`
                : ''}</strong>
            {sel.topic
            ? (
                hasDescription && <p className="muted" style={{ marginTop: 8 }}>{sel.description}</p>
            )
            : (
                <p className="muted" style={{ marginTop: 8 }}>No topic added.</p>
            )}
            {manageable
            ? (
                <div className="actions">
                    <button type="button" className="btn block" onClick={onEditTopic}>
                        {sel.topic
                            ? 'Edit Topic'
                            : 'Add a topic'}
                    </button>
                    <button type="button" className="link-btn danger" onClick={onCancelAppointment}>
                        Cancel Appointment
                    </button>
                    <div className="muted small" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 12px', justifyContent: 'center', paddingTop: 4 }}>
                        <Link to={`/student/appointments/${sel.id}/edit-topic`}>
                            Full edit page
                        </Link>
                        {sel.topic && (
                            <Link to={`/student/appointments/${sel.id}/delete-topic`}>
                                Delete topic
                            </Link>
                        )}
                        <Link to={`/student/appointments/${sel.id}/cancel`}>
                            Cancel page
                        </Link>
                    </div>
                </div>
            )
            : (
                <p className="muted small" style={{ marginTop: 16 }}>
                    Editing is closed for this appointment.
                </p>
            )}
        </aside>
    );
}
