import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageHead from '../../components/PageHead.jsx';

export default function AppointmentConfirmCard({
    title,
    subtitle,
    appointmentId,
    canConfirm,
    confirmLabel,
    confirmBusyLabel,
    confirmClassName = 'btn primary',
    cancelLabel,
    backLabel = 'Back',
    onConfirm,
    header,
    confirmBody,
    blockedMessage,
}) {
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function handleConfirm() {
        if (submitting) {
            return;
        }
        setSubmitting(true);
        setError('');
        try {
            const result = await onConfirm();
            if (result && !result.ok) {
                setError(result.error || 'Could not complete this action.');
            }
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <>
            <PageHead title={title} subtitle={subtitle} />
            <div className="card">
                {error && <p className="form-error" role="alert">{error}</p>}
                {header}
                {canConfirm
                ? (
                    <>
                        {confirmBody}
                        <div className="btn-row">
                            <button
                                type="button"
                                className={confirmClassName}
                                disabled={submitting}
                                onClick={handleConfirm}
                            >
                                {submitting
                                    ? confirmBusyLabel
                                    : confirmLabel}
                            </button>
                            <Link className="btn" to={`/student/appointments?id=${appointmentId}`}>
                                {cancelLabel}
                            </Link>
                        </div>
                    </>
                )
                : (
                    <>
                        <p>{blockedMessage}</p>
                        <div className="btn-row">
                            <Link className="btn" to={`/student/appointments?id=${appointmentId}`}>
                                {backLabel}
                            </Link>
                        </div>
                    </>
                )}
            </div>
        </>
    );
}
