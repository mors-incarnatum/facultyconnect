import { useEffect, useRef, useState } from 'react';

function shouldRestoreStatusFocus({ confirming, restoreStatus, container }) {
    if (confirming || !restoreStatus) {
        return false;
    }
    return Boolean(container);
}

export default function useStatusActionFlow({ appointmentId, compact, updateFacultyStatus, setFeedback, navigate }) {
    const [confirming, setConfirming] = useState(null);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const containerRef = useRef(null);
    const restoreFocusStatus = useRef('');

    useEffect(function () {
        setConfirming(null);
        setError('');
        restoreFocusStatus.current = '';
    }, [appointmentId]);

    useEffect(function () {
        if (shouldRestoreStatusFocus({
            confirming,
            restoreStatus: restoreFocusStatus.current,
            container: containerRef.current
        })) {
            const target = containerRef.current.querySelector(`button[data-status="${restoreFocusStatus.current}"]`);
            restoreFocusStatus.current = '';
            if (target) {
                target.focus();
            }
        }
    }, [confirming]);

    async function applyStatus(status) {
        if (submitting) {
            return;
        }
        setSubmitting(true);
        try {
            const result = await updateFacultyStatus(appointmentId, status);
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
                navigate(`/faculty/consultations/${appointmentId}/updated`, {
                    state: { feedback: message },
                });
            }
        } finally {
            setSubmitting(false);
        }
    }

    function changeStatus(status) {
        if (submitting) {
            return;
        }
        if (status === 'declined' || status === 'cancelled') {
            setConfirming(status);
            return;
        }
        applyStatus(status);
    }

    function keepRequest() {
        restoreFocusStatus.current = confirming || '';
        setConfirming(null);
    }

    return {
        confirming: confirming,
        error: error,
        submitting: submitting,
        containerRef: containerRef,
        applyStatus: applyStatus,
        changeStatus: changeStatus,
        keepRequest: keepRequest,
    };
}
