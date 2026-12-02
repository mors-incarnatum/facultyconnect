import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClockState, useFeedback, useStudentWorkspace } from '../hooks/useApp.js';
import { canManageAppointment } from '../utils/presentation.js';
import Field from './Field.jsx';
import Modal from './Modal.jsx';
import FormErrorSummary from './FormErrorSummary.jsx';
import { normalizeFieldErrors, validateText } from '../utils/validation.js';

function initialForm(appointment) {
    return {
        subject: appointment?.subject || '',
        topic: appointment?.topic || '',
        description: appointment?.description || '',
    };
}

function submitButtonLabel(editing, submitting) {
    if (submitting) {
        return editing ? 'Saving…' : 'Cancelling…';
    }
    return editing ? 'Save changes' : 'Yes, cancel consultation';
}

function AppointmentDialog({ appointment, mode, onClose, onSaved }) {
    const { now } = useClockState();
    const { updateTopic, setStatus } = useStudentWorkspace();
    const { setFeedback } = useFeedback();
    const [form, setForm] = useState(function () { return initialForm(appointment); });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [submitting, setSubmitting] = useState(false);

    useEffect(function () {
        setForm(initialForm(appointment));
        setError('');
        setErrors({});
    }, [appointment?.id]);

    if (!appointment) {
        return null;
    }

    const editing = mode === 'edit';
    const editable = canManageAppointment(appointment, appointment.slot, now);
    const isCourseSpecific = appointment.consultationType === 'course-specific';
    const facultyName = appointment.faculty?.name || 'your faculty member';

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (previous) {
            return Object.assign({}, previous, { [name]: value });
        });
        setErrors(function (previous) {
            const next = Object.assign({}, previous);
            delete next[name];
            return next;
        });
        setError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        if (!editable) {
            setError('This appointment can no longer be changed.');
            return;
        }
        if (editing) {
            const nextErrors = {};
            const subjectError = isCourseSpecific ? '' : validateText(form.subject, { required: true, max: 120 });
            const topicError = validateText(form.topic, { required: true, max: 160 });
            const descriptionError = validateText(form.description, { max: 1000 });
            if (subjectError) nextErrors.subject = subjectError === 'This field is required.' ? 'Enter a subject or course.' : subjectError;
            if (topicError) nextErrors.topic = topicError === 'This field is required.' ? 'Enter a consultation topic.' : topicError;
            if (descriptionError) nextErrors.description = descriptionError;
            if (Object.keys(nextErrors).length) {
                setSubmitAttempt(function (count) { return count + 1; });
                setErrors(nextErrors);
                return;
            }
        }
        setSubmitting(true);
        setError('');
        try {
            const result = editing
                ? await updateTopic(appointment.id, {
                    ...(isCourseSpecific ? {} : { subject: form.subject.trim() }),
                    topic: form.topic.trim(),
                    description: form.description.trim(),
                })
                : await setStatus(appointment.id, 'cancelled');
            if (!result.ok) {
                const serverErrors = normalizeFieldErrors(result.fieldErrors);
                if (Object.keys(serverErrors).length) {
                    setSubmitAttempt(function (count) { return count + 1; });
                    setErrors(serverErrors);
                    setError('');
                    return;
                }
                setError(result.error);
                return;
            }
            setFeedback(editing ? 'Consultation topic updated.' : 'Consultation cancelled. The time is available for other students.');
            onSaved(mode);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal
            title={editing ? 'Edit consultation topic' : 'Cancel consultation?'}
            description={
                editing
                    ? `Update details for your upcoming consultation with ${facultyName}.`
                    : 'Are you sure? This frees up the slot for other students. You can request another time afterwards.'
            }
            className={editing ? 'topic-dialog' : 'cancel-dialog'}
            onClose={submitting ? function () {} : onClose}
        >
            <form onSubmit={handleSubmit} noValidate>
                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                {error && <p className="form-error" role="alert">{error}</p>}
                {!editable && (
                    <p className="notice warn">
                        Changes are available only before a pending or confirmed consultation starts.
                    </p>
                )}
                {editing && (
                    <>
                        <Field
                            name="topic"
                            label="Consultation topic"
                            value={form.topic}
                            onChange={handleChange}
                            autoFocus={editable}
                            disabled={!editable || submitting}
                            required
                            error={errors.topic}
                            maxLength={160}
                        />
                        {isCourseSpecific ? (
                            <div className="field">
                                <strong>Course</strong>
                                <div className="muted">{appointment.subject}</div>
                            </div>
                        ) : (
                            <Field
                                name="subject"
                                label="Subject / course"
                                value={form.subject}
                                onChange={handleChange}
                                disabled={!editable || submitting}
                                required
                                error={errors.subject}
                                maxLength={120}
                            />
                        )}
                        <details className="additional-notes" open={Boolean(appointment.description)}>
                            <summary>Add preparation notes</summary>
                            <Field
                                name="description"
                                label="Preparation notes"
                                as="textarea"
                                value={form.description}
                                onChange={handleChange}
                                disabled={!editable || submitting}
                                error={errors.description}
                                maxLength={1000}
                            />
                        </details>
                    </>
                )}
                <div className="modal-actions">
                    {editing && appointment.topic && editable && (
                        <Link
                            to={`/student/appointments/${appointment.id}/delete-topic`}
                            className="link-btn danger"
                            style={{ marginRight: 'auto', alignSelf: 'center' }}
                            onClick={onClose}
                        >
                            Delete topic
                        </Link>
                    )}
                    <button
                        type="button"
                        className="btn"
                        onClick={onClose}
                        disabled={submitting}
                        autoFocus={!editing || !editable}
                    >
                        {editing ? 'Cancel' : 'Keep consultation'}
                    </button>
                    <button
                        type="submit"
                        className={`btn ${editing ? 'primary' : 'danger'}`}
                        disabled={!editable || submitting}
                    >
                        {submitButtonLabel(editing, submitting)}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

export default AppointmentDialog;
