import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { canManageAppointment } from '../../utils/presentation.js';
import { useApp } from '../../hooks/useApp.js';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import { fmtLong, fmtRange } from '../../utils/format.js';
import { useAppointment } from '../../hooks/useAppointments.js';
import AppointmentNotFound from '../../components/AppointmentNotFound.jsx';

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
    if (!form.subject.trim()) {
        nextErrors.subject = 'Enter the subject or course for this consultation.';
    }
    if (!form.topic.trim()) {
        nextErrors.topic = 'Enter a consultation topic.';
    }
    return nextErrors;
}

function EditTopicPage() {
    const a = useAppointment();
    const { now, updateTopic } = useApp();
    const navigate = useNavigate();
    const appointmentId = a ? a.id : '';
    const [form, setForm] = useState(function () {
        return buildTopicForm(a);
    });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    useEffect(function () {
        setForm(buildTopicForm(a));
        setError('');
        setErrors({});
    }, [appointmentId]);

    if (!a || !a.slot || !a.faculty) {
        return <AppointmentNotFound />;
    }

    const editable = canManageAppointment(a, a.slot, now);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setErrors(function (prev) {
            return Object.assign({}, prev, { [name]: '' });
        });
        setError('');
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (submitting) {
            return;
        }
        const nextErrors = validateTopicForm(form);
        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            setError('Subject and topic are required.');
            return;
        }
        setSubmitting(true);
        setError('');
        try {
            const result = await updateTopic(a.id, {
                subject: form.subject.trim(),
                topic: form.topic.trim(),
                description: form.description.trim(),
            });
            if (!result.ok) {
                setError(result.error);
                return;
            }
            navigate(`/student/appointments/${a.id}/topic-updated`);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <>
            <PageHead
                title="Edit consultation topic"
                subtitle="Update what you would like to discuss before the consultation."
            />
            {!editable ? (
                <div className="card">
                    <div className="notice warn">
                        Topics can only be changed before a pending or confirmed consultation starts.
                    </div>
                    <div className="btn-row">
                        <Link className="btn" to={`/student/appointments?id=${a.id}`}>Back</Link>
                    </div>
                </div>
            ) : (
                <form className="card" onSubmit={handleSubmit} noValidate>
                    <h2 style={{ fontSize: 26, marginBottom: 16 }}>
                        {a.faculty.name} · {fmtLong(a.slot.date)} · {fmtRange(a.slot.start, a.slot.end)}
                    </h2>
                    {error && <div className="form-error" role="alert">{error}</div>}
                    <Field
                        name="subject"
                        label="Subject / course"
                        required
                        error={errors.subject}
                        value={form.subject}
                        onChange={handleChange}
                    />
                    <Field
                        name="topic"
                        label="Consultation topic"
                        required
                        error={errors.topic}
                        value={form.topic}
                        onChange={handleChange}
                    />
                    <Field
                        name="description"
                        label="Description"
                        as="textarea"
                        value={form.description}
                        onChange={handleChange}
                    />
                    <div className="btn-row" style={{ marginTop: 0 }}>
                        <button className="btn primary" type="submit" disabled={submitting}>
                            {submitting ? 'Saving...' : 'Save topic changes'}
                        </button>
                        <Link className="btn" to={`/student/appointments?id=${a.id}`}>Cancel</Link>
                        {a.topic && (
                            <Link className="btn" style={{ border: 0 }} to={`/student/appointments/${a.id}/delete-topic`}>
                                Delete topic
                            </Link>
                        )}
                    </div>
                </form>
            )}
        </>
    );
}

export default EditTopicPage;
