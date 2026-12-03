import { Link } from 'react-router-dom';
import Field from '../../../components/Field.jsx';
import Modal from '../../../components/Modal.jsx';
import { CAMPUS_OPTIONS } from '../../../utils/presentation.js';
import FormErrorSummary from '../../../components/FormErrorSummary.jsx';
import { slotSameDayError } from '../../../utils/validation.js';

export default function AddSlotModal({
    today,
    slotForm,
    slotError,
    slotErrors = {},
    submitAttempt = 0,
    submitting,
    onChange,
    onSubmit,
    onClose,
}) {
    let modalOnClose = onClose;
    if (submitting) {
        modalOnClose = function () {};
    }

    return (
        <Modal
            title="Add availability slot"
            description="Add a one-off 30-minute consultation slot on a specific date."
            onClose={modalOnClose}
        >
            <form onSubmit={onSubmit} noValidate>
                {slotError && <div className="form-error" role="alert">{slotError}</div>}
                <FormErrorSummary errors={slotErrors} submitAttempt={submitAttempt} />
                <Field
                    name="date"
                    label="Date"
                    type="date"
                    min={today}
                    value={slotForm.date}
                    onChange={onChange}
                    required
                    error={slotErrors.date}
                />
                <div className="field-row">
                    <Field
                        name="start"
                        label="Start time"
                        type="time"
                        value={slotForm.start}
                        onChange={onChange}
                        required
                        error={slotErrors.start}
                    />
                    <Field
                        name="end"
                        label="End time"
                        type="time"
                        value={slotForm.end}
                        onChange={onChange}
                        required
                        error={slotSameDayError(slotForm.start) || slotErrors.end}
                    />
                </div>
                <Field name="mode" label="Consultation mode" as="select" value={slotForm.mode} onChange={onChange} error={slotErrors.mode}>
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
                        error={slotErrors.location}
                        maxLength={120}
                    />
                    {slotForm.mode !== 'online' && (
                        <Field
                            name="campus"
                            label="Campus"
                            as="select"
                            value={slotForm.campus || 'Manila'}
                            onChange={onChange}
                            error={slotErrors.campus}
                        >
                            {CAMPUS_OPTIONS.map(function (campus) {
                                return <option key={campus} value={campus}>{campus}</option>;
                            })}
                        </Field>
                    )}
                </div>
                <div className="modal-actions">
                    <button type="button" className="btn" onClick={onClose} disabled={submitting}>Cancel</button>
                    <button type="submit" className="btn primary" disabled={submitting}>
                        {submitting && 'Adding…'}
                        {!submitting && '+ Add consultation slot'}
                    </button>
                </div>
                <p className="muted small faculty-spaced">
                    <Link to="/faculty/availability/new" onClick={onClose}>Open full-page slot form →</Link>
                </p>
            </form>
        </Modal>
    );
}
