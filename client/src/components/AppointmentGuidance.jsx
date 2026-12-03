import { AUTO_DECLINE_HOURS, AUTO_DECLINED_MESSAGE, formatDeadline } from '../utils/presentation.js';

export default function AppointmentGuidance({ status, autoDeclined = false, slot }) {
    let message = '';

    if (status === 'pending') {
        const deadlineText = slot?.date && slot?.start
            ? ` Faculty must accept by ${formatDeadline(slot)} (${AUTO_DECLINE_HOURS} hours before the consultation), or the request is automatically declined.`
            : '';
        message = `Awaiting faculty approval. This time is reserved, but the meeting is not confirmed yet.${deadlineText}`;
    } else if (status === 'confirmed') {
        message = 'Your consultation is confirmed. Review the topic and meeting details before attending.';
    } else if (status === 'completed') {
        message = slot?.mode === 'online'
            ? 'This consultation is complete. The meeting link is no longer available.'
            : 'This consultation is complete. The details remain available in your appointment history.';
    } else if (status === 'declined') {
        message = autoDeclined
            ? AUTO_DECLINED_MESSAGE
            : 'This request was declined. You can choose another available time or faculty member.';
    } else if (status === 'cancelled') {
        message = 'This appointment was cancelled. You can request a new consultation when you are ready.';
    }

    if (!message) {
        return null;
    }

    return <p className="notice appointment-guidance" role="status">{message}</p>;
}
