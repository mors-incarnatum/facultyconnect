import { Link } from 'react-router-dom';
import Field from './Field.jsx';

export function AppointmentFields({ appointment, form, errors, editable, submitting, isCourseSpecific, onChange }) {
    let subjectField = (
        <Field
            name="subject"
            label="Subject / course"
            value={form.subject}
            onChange={onChange}
            disabled={!editable || submitting}
            required
            error={errors.subject}
            maxLength={120}
        />
    );
    if (isCourseSpecific) {
        subjectField = (
            <div className="field">
                <strong>Course</strong>
                <div className="muted">{appointment.subject}</div>
            </div>
        );
    }

    return (
        <>
            <Field
                name="topic"
                label="Consultation topic"
                value={form.topic}
                onChange={onChange}
                autoFocus={editable}
                disabled={!editable || submitting}
                required
                error={errors.topic}
                maxLength={160}
            />
            {subjectField}
            <details className="additional-notes" open={Boolean(appointment.description)}>
                <summary>Add preparation notes</summary>
                <Field
                    name="description"
                    label="Preparation notes"
                    as="textarea"
                    value={form.description}
                    onChange={onChange}
                    disabled={!editable || submitting}
                    error={errors.description}
                    maxLength={1000}
                />
            </details>
        </>
    );
}

function canDeleteAppointmentTopic({ editing, appointment, editable }) {
    if (!editing || !editable) {
        return false;
    }
    return Boolean(appointment?.topic);
}

export function AppointmentActions({ appointment, editing, editable, submitting, onClose, label }) {
    let cancelLabel = 'Keep consultation';
    let submitClassName = 'btn danger';
    if (editing) {
        cancelLabel = 'Cancel';
        submitClassName = 'btn primary';
    }
    const showDeleteTopic = canDeleteAppointmentTopic({ editing, appointment, editable });

    return (
        <div className="modal-actions">
            {showDeleteTopic && (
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
                {cancelLabel}
            </button>
            <button
                type="submit"
                className={submitClassName}
                disabled={!editable || submitting}
            >
                {label}
            </button>
        </div>
    );
}
