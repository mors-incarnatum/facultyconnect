import { useState } from 'react';
import { normalizeFieldErrors, validateText } from '../../utils/validation.js';
import { REQUEST_CLOSED_MESSAGE } from '../../utils/presentation.js';

function validateRequestForm(form, consultationType) {
    const errors = {};
    let subjectError = '';
    if (consultationType === 'general') {
        subjectError = validateText(form.subject, { required: true, max: 120 });
    }
    const topicError = validateText(form.topic, { required: true, max: 160 });
    const descriptionError = validateText(form.description, { max: 1000 });

    if (subjectError) {
        if (subjectError === 'This field is required.') {
            errors.subject = 'Enter the subject or course for this consultation.';
        } else {
            errors.subject = subjectError;
        }
    }
    if (topicError) {
        if (topicError === 'This field is required.') {
            errors.topic = 'Enter a topic so your faculty member can prepare.';
        } else {
            errors.topic = topicError;
        }
    }
    if (descriptionError) {
        errors.description = descriptionError;
    }
    if (consultationType === 'course-specific' && !form.courseSectionId) {
        errors.courseSectionId = 'Choose an enrolled course section.';
    }
    return errors;
}

export default function useRequestSubmission({ form, slot, closed, hasValidType, draftState, createAppointment, navigate }) {
    const [errors, setErrors] = useState({});
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [submitAttempt, setSubmitAttempt] = useState(0);

    async function submitRequest(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        const formElement = event.currentTarget;
        const nextErrors = validateRequestForm(form, form.consultationType);
        if (Object.keys(nextErrors).length > 0) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(nextErrors);
            requestAnimationFrame(function () {
                const invalidElement = formElement.querySelector('[aria-invalid="true"]');
                if (invalidElement) {
                    invalidElement.focus();
                }
            });
            return;
        }
        if (closed) {
            setSubmitError(REQUEST_CLOSED_MESSAGE);
            return;
        }
        if (!hasValidType) {
            return;
        }

        setSubmitting(true);
        setSubmitError('');
        try {
            const payload = {
                slotId: slot.id,
                consultationType: form.consultationType,
                topic: form.topic.trim(),
                description: form.description.trim(),
            };
            if (form.consultationType === 'course-specific') {
                payload.courseSectionId = form.courseSectionId;
            } else {
                payload.subject = form.subject.trim();
            }
            const result = await createAppointment(payload);
            if (result.reason === 'closed') {
                setSubmitError(REQUEST_CLOSED_MESSAGE);
                return;
            }
            if (result.reason === 'conflict') {
                navigate(`/student/booking-conflict?slot=${slot.id}`, { state: draftState });
                return;
            }
            if (!result.ok) {
                const serverErrors = normalizeFieldErrors(result.fieldErrors);
                if (Object.keys(serverErrors).length) {
                    setSubmitAttempt(function (count) { return count + 1; });
                    setErrors(serverErrors);
                    return;
                }
                setSubmitError(result.error || 'Unable to submit consultation request. Try again.');
                return;
            }
            navigate(`/student/request/submitted/${result.id}`);
        } finally {
            setSubmitting(false);
        }
    }

    function clearFieldFeedback(name) {
        setErrors(function (previous) {
            const next = Object.assign({}, previous);
            delete next[name];
            if (name === 'consultationType') {
                delete next.subject;
                delete next.courseSectionId;
            }
            return next;
        });
        setSubmitError('');
    }

    function clearFeedback() {
        setErrors({});
        setSubmitError('');
    }

    return {
        errors: errors,
        submitError: submitError,
        submitting: submitting,
        submitAttempt: submitAttempt,
        submitRequest: submitRequest,
        clearFieldFeedback: clearFieldFeedback,
        clearFeedback: clearFeedback,
    };
}
