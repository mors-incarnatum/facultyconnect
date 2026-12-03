import { useNavigate } from 'react-router-dom';
import { useClockState, useStudentWorkspace } from '../../hooks/useApp.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { fmtLong, fmtRange } from '../../utils/format.js';
import { useAppointment } from '../../hooks/useAppointments.js';
import AppointmentNotFound from '../../components/AppointmentNotFound.jsx';
import { canManageAppointment, topicLine } from '../../utils/presentation.js';
import AppointmentConfirmCard from '../shared/AppointmentConfirmCard.jsx';
import { isIncompleteAppointment } from '../../utils/appointmentHelpers.js';

export default function CancelAppointmentPage() {
    const a = useAppointment();
    const { now } = useClockState();
    const { cancelAppointment } = useStudentWorkspace();
    const navigate = useNavigate();

    if (isIncompleteAppointment(a)) {
        return <AppointmentNotFound />;
    }

    const active = canManageAppointment(a, a.slot, now);

    async function handleCancel() {
        const result = await cancelAppointment(a.id);
        if (result.ok) {
            navigate(`/student/appointments/${a.id}/cancelled`);
        }
        return result;
    }

    return (
        <AppointmentConfirmCard
            title="Cancel this consultation?"
            subtitle="The time slot will become available to other students."
            appointmentId={a.id}
            canConfirm={active}
            confirmLabel="Confirm cancellation"
            confirmBusyLabel="Cancelling…"
            confirmClassName="btn danger"
            cancelLabel="Keep consultation"
            onConfirm={handleCancel}
            header={(
                <>
                    <StatusBadge status={a.status} />
                    <h2 style={{ fontSize: 26, margin: '14px 0 6px' }}>{a.faculty.name}</h2>
                    <p style={{ fontWeight: 600 }}>{fmtLong(a.slot.date)} · {fmtRange(a.slot.start, a.slot.end)}</p>
                    <p className="muted" style={{ margin: '6px 0 18px' }}>{topicLine(a)}</p>
                </>
            )}
            confirmBody={(
                <div className="notice warn">
                    Cancelling lets {a.faculty.name} know you can no longer attend. You can request another time afterwards.
                </div>
            )}
            blockedMessage="This consultation can no longer be cancelled. You can cancel before it starts."
        />
    );
}
