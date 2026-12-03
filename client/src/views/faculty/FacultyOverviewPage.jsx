import { Link } from 'react-router-dom';
import { useAuthState, useClockState } from '../../hooks/useApp.js';
import Avatar from '../../components/Avatar.jsx';
import PageHead from '../../components/PageHead.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { cap, fmtShort, fmtRange } from '../../utils/format.js';
import { STATUSES, isCurrentAppointment, formatSlotLocation } from '../../utils/presentation.js';
import { useFacultyRecords } from '../../hooks/useAppointments.js';
import StatusActions from '../../components/StatusActions.jsx';
import { countByStatus } from '../shared/statusCounts.js';

const FALLBACK_STUDENT = { name: 'Student', program: 'Student' };
const OVERVIEW_RETURN_STATE = { returnTo: '/faculty' };

function FacultyOverviewPage() {
    const { now } = useClockState();
    const { user } = useAuthState();
    const records = useFacultyRecords();
    const statusCounts = countByStatus(records);
    const pending = records.filter(function (a) {
        return a.status === 'pending' && Boolean(a.slot);
    });
function isUpcomingConfirmedAppointment(appointment, now) {
    if (appointment.status !== 'confirmed') {
        return false;
    }
    if (!appointment.slot) {
        return false;
    }
    return isCurrentAppointment(appointment, appointment.slot, now);
}

    const upcoming = records.filter(function (a) {
        return isUpcomingConfirmedAppointment(a, now);
    });

    return (
        <>
            <div className="faculty-welcome">
                <Avatar person={user} size="lg" />
                <div>
                    <PageHead
                        title={`Welcome back, ${(user && user.name) || 'Faculty'}`}
                        subtitle={`${(user && user.rank) || 'Faculty'} · ${(user && user.department) || ''}`}
                    />
                </div>
            </div>
            <div className="stat-grid faculty-stats">
                {STATUSES.map(function (status) {
                    return (
                        <Link className="stat" key={status} to={`/faculty/consultations?status=${status}`}>
                            <span>{cap(status)}</span>
                            <b>{statusCounts[status]}</b>
                        </Link>
                    );
                })}
            </div>
            <div className="faculty-dashboard">
                <section className="card">
                    <h2 className="section-title">Pending requests</h2>
                    {!pending.length && <p className="muted">You're all caught up. No pending requests.</p>}
                    {pending.map(function (appointment) {
                        const student = appointment.student || FALLBACK_STUDENT;
                        return (
                            <article className="req-card" key={appointment.id}>
                                <StatusBadge status={appointment.status} />
                                <div className="request-person">
                                    <Avatar person={student} size="md" />
                                    <div>
                                        <h3>
                                            {student.name || 'Student'}
                                            {student.pronouns && ` · ${student.pronouns}`}
                                        </h3>
                                        <div className="muted small">{student.program || 'Student'}</div>
                                    </div>
                                </div>
                                <p className="when">
                                    {fmtShort(appointment.slot.date)} · {fmtRange(appointment.slot.start, appointment.slot.end)}
                                </p>
                                <div className="topic">
                                    <strong>{appointment.subject} · {appointment.topic || 'No topic added'}</strong>
                                    {appointment.description && <p className="muted">{appointment.description}</p>}
                                </div>
                                <StatusActions appointment={appointment} compact />
                                <p className="faculty-spaced">
                                    <Link
                                        className="btn block"
                                        to={`/faculty/consultations/${appointment.id}`}
                                        state={OVERVIEW_RETURN_STATE}
                                    >
                                        View full request →
                                    </Link>
                                </p>
                            </article>
                        );
                    })}
                </section>
                <section className="card">
                    <h2 className="section-title">Upcoming and ongoing consultations</h2>
                    {!upcoming.length && <p className="muted">No confirmed consultations yet.</p>}
                    {upcoming.map(function (appointment) {
                        const student = appointment.student || FALLBACK_STUDENT;
                        return (
                            <article className="req-card" key={appointment.id}>
                                <StatusBadge status={appointment.status} />
                                <div className="request-person">
                                    <Avatar person={student} size="md" />
                                    <div>
                                        <h3>{student.name || 'Student'} · {appointment.subject}</h3>
                                        <div className="muted small">{student.program || 'Student'}</div>
                                    </div>
                                </div>
                                <p className="muted">
                                    {fmtShort(appointment.slot.date)} · {fmtRange(appointment.slot.start, appointment.slot.end)}
                                    <br />
                                    {formatSlotLocation(appointment.slot)}
                                </p>
                                <p className="faculty-spaced">Topic: {appointment.topic || 'No topic added'}</p>
                                <Link
                                    className="btn block"
                                    to={`/faculty/consultations/${appointment.id}`}
                                    state={OVERVIEW_RETURN_STATE}
                                >
                                    Manage consultation →
                                </Link>
                            </article>
                        );
                    })}
                    <hr className="divider" />
                    <h2>Availability</h2>
                    <p className="muted faculty-spaced">Publish the dates and time slots students can request.</p>
                    <Link className="btn primary block" to="/faculty/availability">Manage my availability →</Link>
                </section>
            </div>
        </>
    );
}

export default FacultyOverviewPage;
