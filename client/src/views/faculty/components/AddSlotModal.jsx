import { Link } from 'react-router-dom';
import Field from '../../../components/Field.jsx';
import Modal from '../../../components/Modal.jsx';
import { CAMPUS_OPTIONS } from '../../../utils/presentation.js';

export default function AddSlotModal({
    today,
    slotForm,
    slotError,
    submitting,
    onChange,
    onSubmit,
    onClose,
}) {
    return (
        <Modal
            title="Add availability slot"
            description="Add a one-off 30-minute consultation slot on a specific date."
            onClose={onClose}
        >
            <form onSubmit={onSubmit} noValidate>
                {slotError && <div className="form-error" role="alert">{slotError}</div>}
                <Field
                    name="date"
                    label="Date"
                    type="date"
                    min={today}
                    value={slotForm.date}
                    onChange={onChange}
                    required
                />
                <div className="field-row">
                    <Field
                        name="start"
                        label="Start time"
                        type="time"
                        value={slotForm.start}
                        onChange={onChange}
                        required
                    />
                    <Field
                        name="end"
                        label="End time"
                        type="time"
                        value={slotForm.end}
                        onChange={onChange}
                        required
                    />
                </div>
                <Field name="mode" label="Consultation mode" as="select" value={slotForm.mode} onChange={onChange}>
                    <option value="in-person">In person</option>
                    <option value="online">Online</option>
                </Field>
                <div className="field-row">
                    <Field
                        name="location"
                        label="Location / meeting details"
                        value={slotForm.location}
                        onChange={onChange}
                        required
                    />
                    {slotForm.mode !== 'online' && (
                        <Field
                            name="campus"
                            label="Campus"
                            as="select"
                            value={slotForm.campus || 'Manila'}
                            onChange={onChange}
                        >
                            {CAMPUS_OPTIONS.map(function (campus) {
                                return <option key={campus} value={campus}>{campus}</option>;
                            })}
                        </Field>
                    )}
                </div>
                <div className="modal-actions">
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="submit" className="btn primary" disabled={submitting}>
                        {submitting ? 'Adding...' : '+ Add consultation slot'}
                    </button>
                </div>
                <p className="muted small faculty-spaced">
                    <Link to="/faculty/availability/new" onClick={onClose}>Open full-page slot form →</Link>
                </p>
            </form>
        </Modal>
    );
}
