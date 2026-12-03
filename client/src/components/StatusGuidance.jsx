import { formatDeadline } from '../utils/presentation.js';

export default function StatusGuidance({ compact, status, statuses, slot }) {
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
        return <p className="muted small">Completion becomes available when the consultation ends.</p>;
    }
    return null;
}
