import { AUTO_DECLINE_HOURS, AUTO_DECLINED_MESSAGE, formatDeadline } from '../utils/presentation.js';

function pendingGuidance(slot) {
    const message = 'Awaiting faculty approval. This time is reserved, but the meeting is not confirmed yet.';
    if (!slot?.date || !slot.start) {
        return message;
    }

    return `${message} Faculty must accept by ${formatDeadline(slot)} (${AUTO_DECLINE_HOURS} hours before the consultation), or the request is automatically declined.`;
}

function completedGuidance(slot) {
    if (slot?.mode === 'online') {
        return 'This consultation is complete. The meeting link is no longer available.';
    }

    return 'This consultation is complete. The details remain available in your appointment history.';
}

function declinedGuidance(autoDeclined) {
    if (autoDeclined) {
        return AUTO_DECLINED_MESSAGE;
    }

    return 'This request was declined. You can choose another available time or faculty member.';
}

function guidanceMessage(status, autoDeclined, slot) {
    switch (status) {
        case 'pending':
            return pendingGuidance(slot);
        case 'confirmed':
            return 'Your consultation is confirmed. Review the topic and meeting details before attending.';
        case 'completed':
            return completedGuidance(slot);
        case 'declined':
            return declinedGuidance(autoDeclined);
        case 'cancelled':
            return 'This appointment was cancelled. You can request a new consultation when you are ready.';
        default:
            return '';
    }
}

export default function AppointmentGuidance({ status, autoDeclined = false, slot }) {
    const message = guidanceMessage(status, autoDeclined, slot);
    if (!message) {
        return null;
    }

    return <p className="notice appointment-guidance" role="status">{message}</p>;
}
