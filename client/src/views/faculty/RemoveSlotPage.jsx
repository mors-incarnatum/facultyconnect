import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuthState, useAppointmentData, useFacultyWorkspace } from '../../hooks/useApp.js';
import PageHead from '../../components/PageHead.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { modeLabel, formatSlotLocation } from '../../utils/presentation.js';
import { fmtShort, fmtRange } from '../../utils/format.js';
import MissingRecord from '../../components/MissingRecord.jsx';

function removalNotice(holder, hasHistory) {
    if (holder) {
        return 'This time is reserved. Manage its appointment before changing availability.';
    }
    if (hasHistory) {
        return 'This slot has appointment history and cannot be removed.';
    }
    return 'Students will no longer be able to request this time slot.';
}

function RemoveSlotPage() {
    const { id } = useParams();
    const { user } = useAuthState();
    const { appointments, getSlot, holderOf } = useAppointmentData();
    const { removeFacultySlot } = useFacultyWorkspace();
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const navigate = useNavigate();
    const slot = getSlot(id);

    if (!slot || slot.facultyId !== user.id) {
        return <MissingRecord availability />;
    }

    const holder = holderOf(id);
    const hasHistory = appointments.some(function (a) {
        return a.slotId === id;
    });
    const locked = Boolean(holder) || hasHistory;

    async function handleRemove() {
        if (submitting || locked) {
            return;
        }
        setSubmitting(true);
        setError('');
        try {
            const result = await removeFacultySlot(id);
            if (!result.ok) {
                setError(result.error);
                return;
            }
            navigate('/faculty/availability/removed', {
                state: {
                    slot: result.slot || slot,
                    feedback: 'Availability slot removed.',
                },
            });
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <>
            <PageHead
                title="Remove this time slot?"
                subtitle="Review the schedule before removing it from your published availability."
            />
            <div className="card">
                <h2>{fmtShort(slot.date)} · {fmtRange(slot.start, slot.end)}</h2>
                <p className="muted faculty-spaced">{modeLabel(slot)} · {formatSlotLocation(slot)}</p>
                <StatusBadge status={(holder && holder.status) || 'available'} />
                <p className="faculty-spaced">{removalNotice(holder, hasHistory)}</p>
                {error && <div className="form-error" role="alert">{error}</div>}
                <div className="btn-row">
                    <button
                        type="button"
                        className="btn danger"
                        disabled={locked || submitting}
                        onClick={handleRemove}
                    >
                        {submitting
                            ? 'Removing…'
                            : 'Remove time slot'}
                    </button>
                    <Link className="btn" to="/faculty/availability/slots">Keep time slot</Link>
                </div>
            </div>
        </>
    );
}

export default RemoveSlotPage;
