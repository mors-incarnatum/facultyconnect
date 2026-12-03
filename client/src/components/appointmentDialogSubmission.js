import { normalizeFieldErrors, validateText } from '../utils/validation.js';

function validateAppointmentForm(form, isCourseSpecific) {
    const errors = {};
    let subjectError = '';
    if (!isCourseSpecific) {
        subjectError = validateText(form.subject, { required: true, max: 120 });
    }
    const topicError = validateText(form.topic, { required: true, max: 160 });
    const descriptionError = validateText(form.description, { max: 1000 });

    if (subjectError) {
        if (subjectError === 'This field is required.') {
            errors.subject = 'Enter a subject or course.';
        } else {
            errors.subject = subjectError;
        }
    }
    if (topicError) {
        if (topicError === 'This field is required.') {
            errors.topic = 'Enter a consultation topic.';
        } else {
            errors.topic = topicError;
        }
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
    const payload = {
        topic: form.topic.trim(),
        description: form.description.trim(),
    };
    if (!isCourseSpecific) {
        payload.subject = form.subject.trim();
    }
    return actions.updateTopic(appointment.id, payload);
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
        if (editing) {
            setFeedback('Consultation topic updated.');
        } else {
            setFeedback('Consultation cancelled. The time is available for other students.');
        }
        onSaved(mode);
    } finally {
        setSubmitting(false);
    }
}
