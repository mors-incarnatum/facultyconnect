import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppointmentData, useClockState, useFacultyWorkspace, useFeedback } from '../hooks/useApp.js';
import { AUTO_DECLINED_FACULTY_MESSAGE, formatDeadline, facultyTransitions } from '../utils/presentation.js';

const STATUS_LABELS = {
    confirmed: 'Accept request',
    declined: 'Decline request',
    completed: 'Mark completed',
    cancelled: 'Cancel consultation',
};

function StatusGuidance({ compact, status, statuses, slot }) {
    if (compact) {
        return null;
    }
    if (status === 'pending' && statuses.length > 0 && slot?.date && slot?.start) {
        return (
            <p className="muted small">
                Accept or decline by {formatDeadline(slot)}. After that the request is automatically declined.
            </p>
        );
    }
    if (status === 'confirmed' && !statuses.includes('completed')) {
        return (
            <p className="muted small">
                Completion becomes available when the consultation ends.
            </p>
        );
    }
    return null;
}

function StatusActions({ appointment, compact = false }) {
    const { now } = useClockState();
    const { updateFacultyStatus } = useFacultyWorkspace();
    const { getSlot } = useAppointmentData();
    const { setFeedback } = useFeedback();
    const navigate = useNavigate();
    const [confirming, setConfirming] = useState(null);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const containerRef = useRef(null);
    const restoreFocusStatus = useRef('');

    useEffect(function () {
        setConfirming(null);
        setError('');
        restoreFocusStatus.current = '';
    }, [appointment?.id]);

    useEffect(function () {
        if (!confirming && restoreFocusStatus.current && containerRef.current) {
            const target = containerRef.current.querySelector(`button[data-status="${restoreFocusStatus.current}"]`);
            restoreFocusStatus.current = '';
            if (target) {
                target.focus();
            }
        }
    }, [confirming]);

    if (!appointment) {
        return null;
    }

    const slot = getSlot(appointment.slotId);
    const statuses = facultyTransitions(appointment, slot, now);

    async function handleApply(status) {
        if (submitting) {
            return;
        }
        setSubmitting(true);
        try {
            const result = await updateFacultyStatus(appointment.id, status);
            setConfirming(null);
            if (!result.ok) {
                setError(result.error);
                return;
            }
            setError('');
            const message = `Consultation is now ${status}.`;
            if (compact) {
                setFeedback(message);
            } else {
                navigate(`/faculty/consultations/${appointment.id}/updated`, {
                    state: { feedback: message },
                });
            }
        } finally {
            setSubmitting(false);
        }
    }

    function handleStatusChange(status) {
        if (submitting) {
            return;
        }
        if (status === 'declined' || status === 'cancelled') {
            setConfirming(status);
            return;
        }
        handleApply(status);
    }

    function handleKeepRequest() {
        restoreFocusStatus.current = confirming || '';
        setConfirming(null);
    }

    if (appointment.autoDeclined) {
        return (
            <div className="stack">
                <p className="notice warn" role="status">{AUTO_DECLINED_FACULTY_MESSAGE}</p>
                {!compact && (
                    <div className="stack">
                        <button type="button" className="btn primary" disabled>{STATUS_LABELS.confirmed}</button>
                        <button type="button" className="btn" disabled>{STATUS_LABELS.declined}</button>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div ref={containerRef} className={compact ? 'btn-row' : 'stack'}>
            {error && <p className="form-error" role="alert">{error}</p>}
            {confirming ? (
                <div className="notice warn status-confirmation" role="group" aria-label="Confirm status change">
                    <p>{STATUS_LABELS[confirming]}? The student's reserved time will be released.</p>
                    <div className="btn-row">
                        <button
                            type="button"
                            autoFocus
                            className="btn"
                            disabled={submitting}
                            onClick={handleKeepRequest}
                        >
                            Keep request
                        </button>
                        <button
                            type="button"
                            className="btn danger"
                            disabled={submitting}
                            onClick={function () { handleApply(confirming); }}
                        >
                            {submitting ? 'Saving…' : `Confirm ${confirming === 'declined' ? 'decline' : 'cancellation'}`}
                        </button>
                    </div>
                </div>
            ) : (
                statuses.map(function (status) {
                    return (
                        <button
                            type="button"
                            key={status}
                            data-status={status}
                            className={`btn ${status === 'confirmed' ? 'primary' : ''}`.trim()}
                            disabled={submitting}
                            onClick={function () { handleStatusChange(status); }}
                        >
                            {submitting ? 'Saving…' : STATUS_LABELS[status]}
                        </button>
                    );
                })
            )}
            <StatusGuidance compact={compact} status={appointment.status} statuses={statuses} slot={slot} />
        </div>
    );
}

export default StatusActions;
