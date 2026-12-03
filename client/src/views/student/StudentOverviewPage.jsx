import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatSlotLocation, isCurrentAppointment } from '../../utils/presentation.js';
import { useAuthState, useClockState, useFacultyDirectory, useStudentWorkspace } from '../../hooks/useApp.js';
import { useStudentRecords } from '../../hooks/useAppointments.js';
import Avatar from '../../components/Avatar.jsx';
import Modal from '../../components/Modal.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import StatusState from '../../components/StatusState.jsx';
import WeekCalendar from '../../components/WeekCalendar.jsx';
import { fmtLong, fmtRange, fmtShort } from '../../utils/format.js';
import { countByStatus } from '../shared/statusCounts.js';
import { businessClockTime } from '../../../../shared/businessTime.mjs';

function greetingForHour(hour) {
    if (hour < 12) {
        return 'Good morning';
    }
    if (hour < 18) {
        return 'Good afternoon';
    }
    return 'Good evening';
}

export default function StudentOverviewPage() {
    const { now } = useClockState();
    const { user } = useAuthState();
    const { getFaculty } = useFacultyDirectory();
    const { bookableFacultyIds, studentEnrolledSections, findClassConflict, isAvailable } = useStudentWorkspace();
    const greeting = greetingForHour(Number(businessClockTime(now).slice(0, 2)));
    const mine = useStudentRecords();
    const { pathname, search } = useLocation();
    const [slotChoices, setSlotChoices] = useState([]);
    const statusCounts = countByStatus(mine);
    const firstName = ((user && user.name) || '').trim().split(/\s+/)[0] || 'Student';

    const calendarFacultyIds = Array.from(new Set(bookableFacultyIds.concat(
        mine.map(function (appointment) { return appointment.slot && appointment.slot.facultyId; }).filter(Boolean)
    )));

    const upcoming = mine
        .filter(function (a) {
            return Boolean(a.slot && a.faculty) && isCurrentAppointment(a, a.slot, now);
        })
        .sort(function (a, b) {
            return (a.slot.date + a.slot.start).localeCompare(b.slot.date + b.slot.start);
        })
        .slice(0, 3);

    function closeSlotDetails() {
        setSlotChoices([]);
    }

    return (
        <>
            <div className="page-head" style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <Avatar person={user} size="lg" />
                <div>
                    <h1 style={{ margin: 0 }}>
                        {greeting}, {firstName}
                        {user && user.pronouns && (
                            <span className="profile-pronouns" style={{ marginLeft: 8, fontSize: 13, fontWeight: 500 }}>
                                {user.pronouns}
                            </span>
                        )}
                    </h1>
                    <p style={{ margin: '4px 0 0' }}>
                        {statusCounts.pending} pending · {statusCounts.confirmed} confirmed · {statusCounts.completed} completed · {statusCounts.declined} declined · {statusCounts.cancelled} cancelled.{' '}
                        <Link to="/student/appointments">View every status in My appointments.</Link>
                        {' · '}
                        <Link to="/student/courses">
                            {studentEnrolledSections.length} enrolled {studentEnrolledSections.length === 1
                                ? 'course'
                                : 'courses'}
                        </Link>
                    </p>
                </div>
            </div>

            <div className="overview-grid student-overview-grid">
                <section>
                    <h2 className="section-title">Upcoming and ongoing consultations</h2>
                    <div className="overview-section-content">
                        {upcoming.length === 0 && (
                            <StatusState
                                tone="empty"
                                icon="calendar"
                                title="Nothing scheduled"
                                description="Find a faculty member to request your next consultation."
                            />
                        )}
                        {upcoming.map(function (a) {
                            const facultyMeta = [a.faculty.rank, a.faculty.department].filter(Boolean).join(' · ');
                            return (
                                <div className="card upcoming-card" key={a.id}>
                                    <StatusBadge status={a.status} />
                                    <div style={{ display: 'flex', gap: 12, alignItems: 'center', margin: '12px 0 8px' }}>
                                        <Avatar person={a.faculty} size="md" />
                                        <div>
                                            <h3 style={{ margin: 0, fontSize: 18 }}>{a.faculty.name}</h3>
                                            {facultyMeta && <div className="muted small">{facultyMeta}</div>}
                                        </div>
                                    </div>
                                    <p className="when">{fmtShort(a.slot.date)} · {fmtRange(a.slot.start, a.slot.end)}</p>
                                    <p className="muted">{a.subject}{a.topic
                                        ? ` · ${a.topic}`
                                        : ''}</p>
                                    <Link className="btn block" to={`/student/appointments?id=${a.id}`}>View appointment →</Link>
                                </div>
                            );
                        })}
                        <p style={{ textAlign: 'center', marginTop: 20 }}>
                            <Link to="/student/appointments">All appointments →</Link>
                        </p>
                    </div>
                </section>
                <section>
                    <h2 className="section-title">Your week at a glance</h2>
                    <WeekCalendar
                        className="overview-calendar"
                        facultyIds={calendarFacultyIds}
                        bookableFacultyIds={bookableFacultyIds}
                        studentId={user && user.id}
                        enrolledSections={studentEnrolledSections}
                        onPick={setSlotChoices}
                    />
                </section>
            </div>
            {slotChoices.length > 0 && (
                <Modal
                    className="overview-slot-dialog"
                    title={slotChoices.length === 1
                        ? 'Consultation time'
                        : 'Consultation times'}
                    onClose={closeSlotDetails}
                >
                    <ul className="overview-slot-choices">
                        {slotChoices.map(function (slot) {
                            const facultyName = getFaculty(slot.facultyId)?.name || 'Faculty';
                            const conflict = findClassConflict(slot);
                            return (
                                <li key={slot.id}>
                                    <h3>{facultyName}</h3>
                                    <p>{fmtLong(slot.date)} · {fmtRange(slot.start, slot.end)}</p>
                                    <p className="muted">{formatSlotLocation(slot)}</p>
                                    {conflict
                                    ? (
                                        <p className="class-conflict-note">
                                            Class conflict with {conflict.courseCode} ({conflict.section}), {fmtRange(conflict.start, conflict.end)}.
                                        </p>
                                    )
                                    : !isAvailable(slot)
                                            ? (
                                        <p className="muted">This time is no longer available.</p>
                                    )
                                            : (
                                        <Link
                                            className="btn primary"
                                            to={`/student/request?slot=${slot.id}`}
                                            state={{ returnTo: pathname + search }}
                                            aria-label={`Request consultation with ${facultyName}`}
                                        >
                                            Request consultation
                                        </Link>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    <div className="btn-row">
                        <button type="button" className="btn" onClick={closeSlotDetails} autoFocus>
                            Back to calendar
                        </button>
                    </div>
                </Modal>
            )}
        </>
    );
}
