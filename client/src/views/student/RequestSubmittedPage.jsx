import { Link } from 'react-router-dom';
import PageHead from '../../components/PageHead.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { AUTO_DECLINE_HOURS, formatSlotLocation, modeLabel, topicLine } from '../../utils/presentation.js';
import { fmtLong, fmtRange } from '../../utils/format.js';
import { useAppointment } from '../../hooks/useAppointments.js';
import AppointmentNotFound from '../../components/AppointmentNotFound.jsx';
import BookingStepper from '../../components/BookingStepper.jsx';
import { isIncompleteAppointment } from '../../utils/appointmentHelpers.js';

export default function RequestSubmittedPage() {
    const a = useAppointment();
    if (isIncompleteAppointment(a)) {
        return <AppointmentNotFound />;
    }

    let title = 'Your consultation request';
    let subtitle = 'View the latest status and details in My appointments.';
    let nextStepMessage = `This appointment is now ${a.status}. Open the appointment record to review its current details.`;
    if (a.status === 'pending') {
        title = 'Your request has been sent';
        subtitle = 'Your time is reserved while you wait for faculty approval.';
        nextStepMessage = `The selected slot is reserved. Your faculty member will review the request; the consultation remains pending until approved. Faculty must accept it at least ${AUTO_DECLINE_HOURS} hours before the consultation, or it is automatically declined.`;
    }
    const facultyLine = [a.faculty.name, a.faculty.department].filter(Boolean).join(' · ');

    return (
        <>
            <PageHead title={title} subtitle={subtitle} />
            <BookingStepper current={4} />
            <div className="card" style={{ padding: 32 }}>
                <StatusBadge status={a.status} />
                <h2 style={{ fontSize: 38, margin: '18px 0 10px' }}>
                    {fmtLong(a.slot.date)} · {fmtRange(a.slot.start, a.slot.end)}
                </h2>
                <h3 style={{ fontSize: 26, margin: '0 0 14px' }}>{facultyLine}</h3>
                <p className="muted">{modeLabel(a.slot)} · {formatSlotLocation(a.slot)}</p>
                <hr className="divider" />
                <strong>{topicLine(a)}</strong>
                {a.description && <p className="muted" style={{ marginTop: 10 }}>{a.description}</p>}
                <div className="notice" style={{ margin: '20px 0', padding: 24 }}>
                    <h3 style={{ fontSize: 24, marginBottom: 10 }}>What happens next</h3>
                    {nextStepMessage}
                </div>
                <div className="btn-row" style={{ marginTop: 0 }}>
                    <Link className="btn primary" to={`/student/appointments?id=${a.id}`}>View my appointment</Link>
                    <Link className="btn" to="/student">Back to overview</Link>
                </div>
            </div>
        </>
    );
}
