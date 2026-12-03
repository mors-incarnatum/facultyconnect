import { Link, useSearchParams } from 'react-router-dom';
import Avatar from '../../components/Avatar.jsx';
import StatusState from '../../components/StatusState.jsx';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { cap, fmtShort, fmtRange } from '../../utils/format.js';
import { STATUSES } from '../../utils/presentation.js';
import { useFacultyRecords } from '../../hooks/useAppointments.js';

const FALLBACK_STUDENT = { name: 'Student' };

function ConsultationsPage() {
    const records = useFacultyRecords();
    const [params, setParams] = useSearchParams();
    const rawStatus = params.get('status') || '';
    let status = '';
    if (STATUSES.includes(rawStatus)) {
        status = rawStatus;
    }
    const invalidStatus = Boolean(rawStatus && !STATUSES.includes(rawStatus));
    const list = records.filter(function (a) {
        return !status || a.status === status;
    });
    let returnTo = '/faculty/consultations';
    if (status) {
        returnTo = `/faculty/consultations?status=${encodeURIComponent(status)}`;
    }

    function handleStatusChange(event) {
        const { value } = event.target;
        if (value) {
            setParams({ status: value });
        } else {
            setParams({});
        }
    }

    return (
        <>
            <PageHead
                title="Consultations"
                subtitle="Review requests, manage upcoming consultations, and view previous appointment records."
            />
            {invalidStatus && (
                <div className="form-error" role="alert">
                    The status filter is invalid. <button className="btn" type="button" onClick={function () { setParams({}); }}>Clear filter</button>
                </div>
            )}
            <div className="filters">
                <Field
                    name="status"
                    label="Filter consultations by status"
                    as="select"
                    value={status}
                    onChange={handleStatusChange}
                >
                    <option value="">All statuses</option>
                    {STATUSES.map(function (value) {
                        return <option key={value} value={value}>{cap(value)}</option>;
                    })}
                </Field>
            </div>
            <section className="card consultation-records">
                <h2>All consultation records</h2>
                <p className="muted faculty-spaced">Pending, confirmed, completed, declined, and cancelled appointments.</p>
                {!list.length && (
                    <div className="empty">
                        <h3>No consultations here</h3>
                        <p className="muted">Try another status filter.</p>
                    </div>
                )}
                {list.map(function (appointment) {
                    const student = appointment.student || FALLBACK_STUDENT;
                    return (
                        <div className="appt-row" key={appointment.id}>
                            <div style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0 }}>
                                <Avatar person={student} size="sm" />
                                <div style={{ minWidth: 0 }}>
                                    <strong>
                                        {student.name || 'Student'} · {appointment.subject} · {appointment.topic || 'No topic added'}
                                    </strong>
                                    {appointment.slot && (
                                        <span className="meta">
                                            {fmtShort(appointment.slot.date)} · {fmtRange(appointment.slot.start, appointment.slot.end)}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <StatusBadge status={appointment.status} />
                            <Link
                                className="btn"
                                to={`/faculty/consultations/${appointment.id}`}
                                state={{ returnTo: returnTo }}
                            >
                                View details
                            </Link>
                        </div>
                    );
                })}
            </section>
        </>
    );
}

export default ConsultationsPage;
