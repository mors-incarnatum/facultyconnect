import { useNavigate } from 'react-router-dom';
import { useClockState, useStudentWorkspace } from '../../hooks/useApp.js';
import { useAppointment } from '../../hooks/useAppointments.js';
import AppointmentNotFound from '../../components/AppointmentNotFound.jsx';
import { canManageAppointment, topicLine } from '../../utils/presentation.js';
import AppointmentConfirmCard from '../shared/AppointmentConfirmCard.jsx';

export default function DeleteTopicPage() {
    const a = useAppointment();
    const { now } = useClockState();
    const { deleteTopic } = useStudentWorkspace();
    const navigate = useNavigate();

    if (!a || !a.slot || !a.faculty) {
        return <AppointmentNotFound />;
    }

    const canDelete = Boolean(a.topic) && canManageAppointment(a, a.slot, now);

    async function handleDelete() {
        const result = await deleteTopic(a.id);
        if (result.ok) {
            navigate(`/student/appointments/${a.id}/topic-deleted`);
        }
        return result;
    }

    return (
        <AppointmentConfirmCard
            title="Delete this consultation topic?"
            subtitle="Your appointment will remain scheduled."
            appointmentId={a.id}
            canConfirm={canDelete}
            confirmLabel="Delete topic"
            confirmBusyLabel="Deleting…"
            confirmClassName="btn danger"
            cancelLabel="Keep topic"
            onConfirm={handleDelete}
            confirmBody={(
                <>
                    <h2 style={{ fontSize: 26, marginBottom: 10 }}>{topicLine(a)}</h2>
                    {a.description && <p className="muted" style={{ marginBottom: 14 }}>{a.description}</p>}
                    <p>Deleting removes the consultation topic and description. It does not cancel your appointment.</p>
                </>
            )}
            blockedMessage={
                a.topic
                    ? 'Topics can only be deleted before a pending or confirmed consultation starts.'
                    : 'This appointment has no topic to delete.'
            }
        />
    );
}
