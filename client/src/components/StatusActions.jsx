import { useNavigate } from 'react-router-dom';
import { useAppointmentData, useClockState, useFacultyWorkspace, useFeedback } from '../hooks/useApp.js';
import { AUTO_DECLINED_FACULTY_MESSAGE, facultyTransitions } from '../utils/presentation.js';
import StatusGuidance from './StatusGuidance.jsx';
import StatusConfirmation from './StatusConfirmation.jsx';
import useStatusActionFlow from './useStatusActionFlow.js';

const STATUS_LABELS = {
    confirmed: 'Accept request',
    declined: 'Decline request',
    completed: 'Mark completed',
    cancelled: 'Cancel consultation',
};

function StatusActions({ appointment, compact = false }) {
    const { now } = useClockState();
    const { updateFacultyStatus } = useFacultyWorkspace();
    const { getSlot } = useAppointmentData();
    const { setFeedback } = useFeedback();
    const navigate = useNavigate();
    const flow = useStatusActionFlow({
        appointmentId: appointment && appointment.id,
        compact: compact,
        updateFacultyStatus: updateFacultyStatus,
        setFeedback: setFeedback,
        navigate: navigate,
    });
    const { confirming, error, submitting, containerRef } = flow;

    if (!appointment) {
        return null;
    }

    const slot = getSlot(appointment.slotId);
    const statuses = facultyTransitions(appointment, slot, now);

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

    let containerClassName = 'stack';
    if (compact) {
        containerClassName = 'btn-row';
    }

    let actionContent;
    if (confirming) {
        let confirmActionWord = 'cancellation';
        if (confirming === 'declined') {
            confirmActionWord = 'decline';
        }
        actionContent = (
            <StatusConfirmation
                prompt={`${STATUS_LABELS[confirming]}? The student's reserved time will be released.`}
                confirmLabel={`Confirm ${confirmActionWord}`}
                submitting={submitting}
                onKeep={flow.keepRequest}
                onConfirm={function () { flow.applyStatus(confirming); }}
            />
        );
    } else {
        actionContent = statuses.map(function (status) {
            let buttonClassName = 'btn';
            if (status === 'confirmed') {
                buttonClassName = 'btn primary';
            }
            let buttonLabel = STATUS_LABELS[status];
            if (submitting) {
                buttonLabel = 'Saving…';
            }
            return (
                <button
                    type="button"
                    key={status}
                    data-status={status}
                    className={buttonClassName}
                    disabled={submitting}
                    onClick={function () { flow.changeStatus(status); }}
                >
                    {buttonLabel}
                </button>
            );
        });
    }

    return (
        <div ref={containerRef} className={containerClassName}>
            {error && <p className="form-error" role="alert">{error}</p>}
            {actionContent}
            <StatusGuidance compact={compact} status={appointment.status} statuses={statuses} slot={slot} />
        </div>
    );
}

export default StatusActions;
