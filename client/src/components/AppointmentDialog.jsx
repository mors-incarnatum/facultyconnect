import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../hooks/useApp.js';
import { canManageAppointment } from '../utils/presentation.js';
import Field from './Field.jsx';
import Modal from './Modal.jsx';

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
    return editing ? 'Save Changes' : 'Yes, Cancel Consultation';
}

function AppointmentDialog({ appointment, mode, onClose, onSaved }) {
    const { now, updateTopic, setStatus, setFeedback } = useApp();
    const [form, setForm] = useState(function () { return initialForm(appointment); });
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(function () {
        setForm(initialForm(appointment));
        setError('');
    }, [appointment?.id]);

    if (!appointment) {
        return null;
    }

    const editing = mode === 'edit';
    const editable = canManageAppointment(appointment, appointment.slot, now);
    const facultyName = appointment.faculty?.name || 'your faculty member';

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (previous) {
            return Object.assign({}, previous, { [name]: value });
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
        if (editing && (!form.subject.trim() || !form.topic.trim())) {
            setError('Subject and topic are required.');
            return;
        }
        setSubmitting(true);
        try {
            const result = editing
                ? await updateTopic(appointment.id, {
                    subject: form.subject.trim(),
                    topic: form.topic.trim(),
                    description: form.description.trim(),
                })
                : await setStatus(appointment.id, 'cancelled');
            if (!result.ok) {
                setError(result.error);
                return;
            }
            setFeedback(editing ? 'Topic updated in-place.' : 'Consultation cancelled. The time is available for other students.');
            onSaved(mode);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal
            title={editing ? 'Edit Consultation Topic' : 'Cancel Consultation?'}
            description={
                editing
                    ? `Update notes for your upcoming session with ${facultyName}.`
                    : 'Are you sure? This frees up the slot for other students. You can request another time afterwards.'
            }
            className={editing ? 'topic-dialog' : 'cancel-dialog'}
            onClose={submitting ? function () {} : onClose}
        >
            <form onSubmit={handleSubmit} noValidate>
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
                            label="Topic / Discussion Goal"
                            value={form.topic}
                            onChange={handleChange}
                            autoFocus={editable}
                            disabled={!editable || submitting}
                            required
                        />
                        <Field
                            name="subject"
                            label="Subject / course"
                            value={form.subject}
                            onChange={handleChange}
                            disabled={!editable || submitting}
                            required
                        />
                        <details className="additional-notes" open={Boolean(appointment.description)}>
                            <summary>Preparation notes (optional)</summary>
                            <Field
                                name="description"
                                label="Preparation notes"
                                as="textarea"
                                value={form.description}
                                onChange={handleChange}
                                disabled={!editable || submitting}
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
                        {editing ? 'Cancel' : 'Keep Appointment'}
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
