import { Link } from 'react-router-dom';
import Field from './Field.jsx';

export function AppointmentFields({ appointment, form, errors, editable, submitting, isCourseSpecific, onChange }) {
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
                    onChange={onChange}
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
                    onChange={onChange}
                    disabled={!editable || submitting}
                    error={errors.description}
                    maxLength={1000}
                />
            </details>
        </>
    );
}

export function AppointmentActions({ appointment, editing, editable, submitting, onClose, label }) {
    return (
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
                {label}
            </button>
        </div>
    );
}
