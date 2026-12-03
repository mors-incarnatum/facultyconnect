import { useEffect, useState } from 'react';
import { isIncompleteAppointment } from '../../utils/appointmentHelpers.js';
import { Link, useNavigate } from 'react-router-dom';
import { canManageAppointment } from '../../utils/presentation.js';
import { useClockState, useStudentWorkspace } from '../../hooks/useApp.js';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import { fmtLong, fmtRange } from '../../utils/format.js';
import { useAppointment } from '../../hooks/useAppointments.js';
import AppointmentNotFound from '../../components/AppointmentNotFound.jsx';
import FormErrorSummary from '../../components/FormErrorSummary.jsx';
import { validateText, normalizeFieldErrors } from '../../utils/validation.js';

function buildTopicForm(appointment) {
    if (!appointment) {
        return { subject: '', topic: '', description: '' };
    }
    return {
        subject: appointment.subject || '',
        topic: appointment.topic || '',
        description: appointment.description || '',
    };
}

function validateTopicForm(form) {
    const nextErrors = {};
    const subjectError = validateText(form.subject, { required: true, max: 120 });
    const topicError = validateText(form.topic, { required: true, max: 160 });
    const descriptionError = validateText(form.description, { max: 1000 });
    if (subjectError) {
        if (subjectError === 'This field is required.') {
            nextErrors.subject = 'Enter the subject or course for this consultation.';
        } else {
            nextErrors.subject = subjectError;
        }
    }
    if (topicError) {
        if (topicError === 'This field is required.') {
            nextErrors.topic = 'Enter a consultation topic.';
        } else {
            nextErrors.topic = topicError;
        }
    }
    if (descriptionError) {
        nextErrors.description = descriptionError;
    }
    return nextErrors;
}

function EditTopicPage() {
    const a = useAppointment();
    const { now } = useClockState();
    const { updateTopic } = useStudentWorkspace();
    const navigate = useNavigate();
    let appointmentId = '';
    if (a) {
        appointmentId = a.id;
    }
    const [form, setForm] = useState(function () {
        return buildTopicForm(a);
    });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [submitting, setSubmitting] = useState(false);

    useEffect(function () {
        setForm(buildTopicForm(a));
        setError('');
        setErrors({});
    }, [appointmentId]);

    if (isIncompleteAppointment(a)) {
        return <AppointmentNotFound />;
    }

    const editable = canManageAppointment(a, a.slot, now);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next[name];
            return next;
        });
        setError('');
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (submitting) {
            return;
        }
        const isCourseSpecific = a.consultationType === 'course-specific';
        const nextErrors = validateTopicForm(form);
        if (isCourseSpecific) {
            delete nextErrors.subject;
        }
        if (Object.keys(nextErrors).length > 0) {
            setSubmitAttempt(function (count) { return count + 1; });
            setErrors(nextErrors);
            setError('');
            return;
        }
        setSubmitting(true);
        setError('');
        try {
            const payload = {
                topic: form.topic.trim(),
                description: form.description.trim(),
            };
            if (!isCourseSpecific) {
                payload.subject = form.subject.trim();
            }
            const result = await updateTopic(a.id, payload);
            if (!result.ok) {
                const serverErrors = normalizeFieldErrors(result.fieldErrors);
                if (Object.keys(serverErrors).length) {
                    setSubmitAttempt(function (count) { return count + 1; });
                    setErrors(serverErrors);
                    return;
                }
                setError(result.error);
                return;
            }
            navigate(`/student/appointments/${a.id}/topic-updated`);
        } finally {
            setSubmitting(false);
        }
    }

    if (!editable) {
        return (
            <>
                <PageHead
                    title="Edit consultation topic"
                    subtitle="Update what you would like to discuss before the consultation."
                />
                <div className="card">
                    <div className="notice warn">
                        Topics can only be changed before a pending or confirmed consultation starts.
                    </div>
                    <div className="btn-row">
                        <Link className="btn" to={`/student/appointments?id=${a.id}`}>Back</Link>
                    </div>
                </div>
            </>
        );
    }

    let subjectField = (
        <Field
            name="subject"
            label="Subject / course"
            required
            error={errors.subject}
            value={form.subject}
            onChange={handleChange}
            maxLength={120}
        />
    );
    if (a.consultationType === 'course-specific') {
        subjectField = (
            <div className="field">
                <strong>Course</strong>
                <div className="muted">{a.subject}</div>
            </div>
        );
    }

    let submitLabel = 'Save topic changes';
    if (submitting) {
        submitLabel = 'Saving…';
    }

    return (
        <>
            <PageHead
                title="Edit consultation topic"
                subtitle="Update what you would like to discuss before the consultation."
            />
            <form className="card" onSubmit={handleSubmit} noValidate>
                <h2 style={{ fontSize: 26, marginBottom: 16 }}>
                    {a.faculty.name} · {fmtLong(a.slot.date)} · {fmtRange(a.slot.start, a.slot.end)}
                </h2>
                {error && <div className="form-error" role="alert">{error}</div>}
                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                {subjectField}
                    <Field
                        name="topic"
                        label="Consultation topic"
                        required
                        error={errors.topic}
                        value={form.topic}
                        onChange={handleChange}
                        maxLength={160}
                    />
                    <Field
                        name="description"
                        label="Preparation notes"
                        as="textarea"
                        value={form.description}
                        onChange={handleChange}
                        error={errors.description}
                        maxLength={1000}
                    />
                    <div className="btn-row" style={{ marginTop: 0 }}>
                        <button className="btn primary" type="submit" disabled={submitting}>
                            {submitLabel}
                        </button>
                        <Link className="btn" to={`/student/appointments?id=${a.id}`}>Cancel</Link>
                        {a.topic && (
                            <Link className="btn" style={{ border: 0 }} to={`/student/appointments/${a.id}/delete-topic`}>
                                Delete topic
                            </Link>
                        )}
                    </div>
                </form>
        </>
    );
}

export default EditTopicPage;
