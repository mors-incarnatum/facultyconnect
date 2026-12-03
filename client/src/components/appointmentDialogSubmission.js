import { normalizeFieldErrors, validateText } from '../utils/validation.js';

function validateAppointmentForm(form, isCourseSpecific) {
    const errors = {};
    const subjectError = isCourseSpecific
        ? ''
        : validateText(form.subject, { required: true, max: 120 });
    const topicError = validateText(form.topic, { required: true, max: 160 });
    const descriptionError = validateText(form.description, { max: 1000 });

    if (subjectError) {
        errors.subject = subjectError === 'This field is required.'
            ? 'Enter a subject or course.'
            : subjectError;
    }
    if (topicError) {
        errors.topic = topicError === 'This field is required.'
            ? 'Enter a consultation topic.'
            : topicError;
    }
    if (descriptionError) {
        errors.description = descriptionError;
    }
    return errors;
}

function submitAppointmentAction({ editing, appointment, form, isCourseSpecific, actions }) {
    if (!editing) {
        return actions.cancelAppointment(appointment.id);
    }
    return actions.updateTopic(appointment.id, {
        ...(isCourseSpecific ? {} : { subject: form.subject.trim() }),
        topic: form.topic.trim(),
        description: form.description.trim(),
    });
}

export function handleSubmissionFailure(result, setErrors, setError, setSubmitAttempt) {
    const serverErrors = normalizeFieldErrors(result.fieldErrors);
    if (Object.keys(serverErrors).length) {
        setSubmitAttempt(function (count) { return count + 1; });
        setErrors(serverErrors);
        setError('');
    } else {
        setError(result.error);
    }
}

export function validateSubmission({ editable, editing, form, isCourseSpecific, setError, setErrors, setSubmitAttempt }) {
    if (!editable) {
        setError('This appointment can no longer be changed.');
        return false;
    }
    if (!editing) {
        return true;
    }

    const nextErrors = validateAppointmentForm(form, isCourseSpecific);
    if (!Object.keys(nextErrors).length) {
        return true;
    }
    setSubmitAttempt(function (count) { return count + 1; });
    setErrors(nextErrors);
    return false;
}

export async function performAppointmentSubmission({
    editing,
    appointment,
    form,
    isCourseSpecific,
    actions,
    setSubmitting,
    setError,
    setErrors,
    setSubmitAttempt,
    setFeedback,
    onSaved,
    mode,
}) {
    setSubmitting(true);
    setError('');
    try {
        const result = await submitAppointmentAction({
            editing,
            appointment,
            form,
            isCourseSpecific,
            actions,
        });
        if (!result.ok) {
            handleSubmissionFailure(result, setErrors, setError, setSubmitAttempt);
            return;
        }
        setFeedback(editing
            ? 'Consultation topic updated.'
            : 'Consultation cancelled. The time is available for other students.');
        onSaved(mode);
    } finally {
        setSubmitting(false);
    }
}
