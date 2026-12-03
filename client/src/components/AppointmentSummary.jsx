import Avatar from './Avatar.jsx';
import StatusBadge from './StatusBadge.jsx';
import { formatSlotLocation, modeLabel } from '../utils/presentation.js';
import { fmtLong, fmtRange } from '../utils/format.js';

function hasSlotLocation(slot, appointment) {
    if (!slot) {
        return false;
    }
    if (appointment.joinLocation) {
        return true;
    }
    return Boolean(slot.location);
}

function AppointmentSummary({ appointment, children }) {
    if (!appointment) {
        return null;
    }

    const { status, student, slot, subject, topic, description, consultationType } = appointment;
    const studentName = student?.name || 'Student';
    const studentMeta = [student?.email, student?.yearLevel].filter(Boolean).join(' · ');
    let notesText = description;
    if (!notesText && !topic) {
        notesText = 'No topic added.';
    } else if (!notesText) {
        notesText = null;
    }

    let slotLocationText = '';
    if (hasSlotLocation(slot, appointment)) {
        slotLocationText = ` · ${formatSlotLocation(Object.assign({}, slot, { location: appointment.joinLocation || slot.location }))}`;
    }

    let consultationTypeLabel = 'General consultation';
    if (consultationType === 'course-specific') {
        consultationTypeLabel = 'Course-specific consultation';
    }

    let topicSuffix = '';
    if (topic) {
        topicSuffix = ` · ${topic}`;
    }

    return (
        <div className="card detail consultation-summary">
            <StatusBadge status={status} />
            <div className="consultation-student">
                <Avatar person={student} size="lg" />
                <div>
                    <h3>
                        {studentName}
                        {student?.pronouns && (
                            <span className="profile-pronouns">
                                {student.pronouns}
                            </span>
                        )}
                    </h3>
                    <p className="muted small">{student?.program || 'Student'}</p>
                    {studentMeta && <p className="muted small">{studentMeta}</p>}
                </div>
            </div>
            {slot?.date && <h2>{fmtLong(slot.date)}</h2>}
            {slot?.start && slot?.end && (
                <p className="consultation-time">{fmtRange(slot.start, slot.end)}</p>
            )}
            {slot && (
                <p className="muted faculty-spaced">
                    {modeLabel(slot)}{slotLocationText}
                </p>
            )}
            {consultationType && (
                <p className="muted small" style={{ marginBottom: 4 }}>
                    {consultationTypeLabel}
                </p>
            )}
            <strong>{subject}{topicSuffix}</strong>
            {notesText && <p className="muted faculty-spaced">{notesText}</p>}
            {children}
        </div>
    );
}

export default AppointmentSummary;
