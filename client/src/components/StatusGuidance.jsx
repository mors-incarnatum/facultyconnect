import { formatDeadline } from '../utils/presentation.js';

function shouldShowPendingDeadline({ status, statuses, slot }) {
    if (status !== 'pending') {
        return false;
    }
    if (statuses.length === 0) {
        return false;
    }
    return Boolean(slot?.date && slot?.start);
}

export default function StatusGuidance({ compact, status, statuses, slot }) {
    if (compact) {
        return null;
    }
    if (shouldShowPendingDeadline({ status, statuses, slot })) {
        return (
            <p className="muted small">
                Accept or decline by {formatDeadline(slot)}. After that the request is automatically declined.
            </p>
        );
    }
    if (status === 'confirmed' && !statuses.includes('completed')) {
        return <p className="muted small">Completion becomes available when the consultation ends.</p>;
    }
    return null;
}
