import { Link } from 'react-router-dom';
import { useAppointment } from '../hooks/useAppointments.js';
import { fmtLong, fmtRange } from '../utils/format.js';
import { topicLine } from '../utils/presentation.js';
import AppointmentNotFound from './AppointmentNotFound.jsx';
import PageHead from './PageHead.jsx';
import StatusBadge from './StatusBadge.jsx';

const outcomes = {
    updated: {
        title: 'Consultation topic updated',
        subtitle: 'Your faculty member can view the revised topic before your meeting.',
    },
    deleted: {
        title: 'Consultation topic deleted',
        subtitle: 'Your appointment is still scheduled.',
        message: 'No topic added. You can add one again at any time before the consultation.',
    },
    cancelled: {
        title: 'Appointment cancelled',
        subtitle: 'The record stays in your previous appointments.',
        message: 'Need another time? Browse open consultation slots.',
    },
};

function canShowAppointmentOutcome(details, appointment) {
    if (!details) {
        return false;
    }

    return Boolean(appointment?.slot);
}

function AppointmentOutcomeBody({ outcome, appointment, message }) {
    if (outcome !== 'updated') {
        return <p className="muted">{message}</p>;
    }

    return (
        <>
            <strong>{topicLine(appointment)}</strong>
            {appointment.description && <p className="muted faculty-spaced">{appointment.description}</p>}
        </>
    );
}

function AppointmentOutcome({ outcome }) {
    const a = useAppointment();
    const details = outcomes[outcome];
    if (!canShowAppointmentOutcome(details, a)) {
        return <AppointmentNotFound />;
    }

    const { title, subtitle, message } = details;
    const facultyName = a.faculty?.name || 'Faculty';

    let backLabel = 'Back to my appointments';
    if (outcome === 'cancelled') {
        backLabel = 'View the cancelled record';
    }

    return (
        <>
            <PageHead title={title} subtitle={subtitle} />
            <div className="card">
                <StatusBadge status={a.status} />
                <h2 className="section-title">
                    {facultyName} · {fmtLong(a.slot.date)} · {fmtRange(a.slot.start, a.slot.end)}
                </h2>
                <AppointmentOutcomeBody outcome={outcome} appointment={a} message={message} />
                <div className="btn-row">
                    <Link className="btn primary" to={`/student/appointments?id=${a.id}`}>
                        {backLabel}
                    </Link>
                    {outcome === 'deleted' && (
                        <Link className="btn" to={`/student/appointments/${a.id}/edit-topic`}>Add a topic</Link>
                    )}
                    {outcome === 'cancelled' && (
                        <>
                            <Link className="btn" to="/student">Back to overview</Link>
                            <Link className="btn" to="/student/faculty">Find faculty</Link>
                        </>
                    )}
                </div>
            </div>
        </>
    );
}

export default AppointmentOutcome;
