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
    let joinLocation = '';
    if (sel.status === 'confirmed') {
        joinLocation = sel.joinLocation || '';
    }

    let slotSection = (
        <p className="muted">Schedule details are unavailable for this appointment.</p>
    );
    if (slot) {
        let locationText = `${modeLabel(slot)} · ${formatSlotLocation(slot)}`;
        if (slot.mode === 'online') {
            locationText = formatSlotLocation(Object.assign({}, slot, { location: joinLocation }));
        }
        slotSection = (
            <>
                <div className="day">{fmtLong(slot.date)}</div>
                <div className="time">{fmtTime(slot.start)}–{fmtTime(slot.end)}</div>
                <p className="muted">
                    {locationText}
                </p>
                <AppointmentGuidance status={sel.status} autoDeclined={sel.autoDeclined} slot={slot} />
            </>
        );
    }

    let consultationTypeLabel = 'General consultation';
    if (sel.consultationType === 'course-specific') {
        consultationTypeLabel = 'Course-specific consultation';
    }

    let topicSuffix = '';
    let topicDescription = <p className="muted" style={{ marginTop: 8 }}>No topic added.</p>;
    let topicButtonLabel = 'Add a topic';
    if (sel.topic) {
        topicSuffix = ` · ${sel.topic}`;
        topicDescription = hasDescription && <p className="muted" style={{ marginTop: 8 }}>{sel.description}</p>;
        topicButtonLabel = 'Edit Topic';
    }

    let actionsSection = (
        <p className="muted small" style={{ marginTop: 16 }}>
            Editing is closed for this appointment.
        </p>
    );
    if (manageable) {
        actionsSection = (
            <div className="actions">
                <button type="button" className="btn block" onClick={onEditTopic}>
                    {topicButtonLabel}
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
        );
    }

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
            {slotSection}
            <hr className="divider" />
            {sel.consultationType && (
                <p className="muted small" style={{ marginTop: 0 }}>
                    {consultationTypeLabel}
                </p>
            )}
            <strong>{sel.subject}{topicSuffix}</strong>
            {topicDescription}
            {actionsSection}
        </aside>
    );
}
