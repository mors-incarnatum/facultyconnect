import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../../hooks/useApp.js';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import MissingRecord from '../../components/MissingRecord.jsx';
import { CAMPUS_OPTIONS } from '../../utils/presentation.js';
import { addMinutes, minutesBetween } from '../../utils/format.js';
import FormErrorSummary from '../../components/FormErrorSummary.jsx';
import { isCalendarDate, normalizeFieldErrors, validateText } from '../../utils/validation.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function buildInitialForm(slot, today, user) {
    if (slot) {
        return Object.assign({}, slot, {
            location: slot.location || '',
            campus: slot.campus || '',
        });
    }
    return {
        date: today,
        start: '14:00',
        end: '14:30',
        mode: 'in-person',
        location: (user && user.office) || '',
        campus: (user && user.campus) || 'Manila',
    };
}

function validateSlotForm(form, today) {
    const newErrors = {};
    if (!isCalendarDate(form.date)) {
        newErrors.date = 'Enter a valid date.';
    } else if (form.date < today) {
        newErrors.date = 'Choose today or a future date.';
    }

    if (!form.start || !TIME_PATTERN.test(form.start)) {
        newErrors.start = 'Enter a valid start time.';
    }
    if (!form.end || !TIME_PATTERN.test(form.end)) {
        newErrors.end = 'Enter a valid end time.';
    }

    if (!newErrors.start && !newErrors.end) {
        const duration = minutesBetween(form.start, form.end);
        if (duration <= 0) {
            newErrors.end = 'End time must be after start time on the same day.';
        } else if (duration !== 30) {
            newErrors.end = 'Each consultation slot must be 30 minutes.';
        }
    }

    const locationError = validateText(form.location, { required: true, max: 120 });
    if (locationError) newErrors.location = locationError === 'This field is required.' ? 'Enter a location or meeting details.' : locationError;
    if (!['in-person', 'online'].includes(form.mode)) newErrors.mode = 'Choose a valid consultation mode.';
    if (form.mode !== 'online' && !CAMPUS_OPTIONS.includes(form.campus || 'Manila')) newErrors.campus = 'Choose a valid campus.';
    return newErrors;
}

function inferErrorField(message) {
    if (/date/i.test(message)) {
        return 'date';
    }
    if (/location/i.test(message)) {
        return 'location';
    }
    if (/start/i.test(message)) {
        return 'start';
    }
    return 'end';
}

function focusInvalidField(formElement) {
    requestAnimationFrame(function () {
        const invalidEl = formElement.querySelector('[aria-invalid="true"]');
        if (invalidEl) {
            invalidEl.focus();
        }
    });
}

function SlotFormPage() {
    const { id } = useParams();
    const { today, user, appointments, getSlot, holderOf, saveFacultySlot } = useApp();
    const navigate = useNavigate();
    const slot = id ? getSlot(id) : null;
    const [form, setForm] = useState(function () {
        return buildInitialForm(slot, today, user);
    });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    useEffect(function () {
        setForm(buildInitialForm(slot, today, user));
        setError('');
        setErrors({});
    }, [id, slot, today, user]);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            const next = Object.assign({}, prev, { [name]: value });
            if (name === 'mode') {
                next.campus = value === 'online' ? '' : (prev.campus || (user && user.campus) || 'Manila');
            }
            if (name === 'start' && TIME_PATTERN.test(value)) {
                const startMins = minutesBetween('00:00', value);
                if (startMins + 30 < 24 * 60) {
                    next.end = addMinutes(value, 30);
                }
            }
            return next;
        });
        setErrors(function (prev) {
            return Object.assign({}, prev, { [name]: '', end: name === 'start' ? '' : prev.end });
        });
        setError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        const formElement = event.currentTarget;
        const nextErrors = validateSlotForm(form, today);
        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            focusInvalidField(formElement);
            return;
        }
        setSubmitting(true);
        try {
            const result = await saveFacultySlot(form, id);
            if (!result.ok) {
                const serverErrors = normalizeFieldErrors(result.fieldErrors);
                if (Object.keys(serverErrors).length) {
                    setErrors(serverErrors);
                    setError('');
                    focusInvalidField(formElement);
                    return;
                }
                const field = inferErrorField(result.error || '');
                setErrors({ [field]: result.error });
                setError(result.error);
                focusInvalidField(formElement);
                return;
            }
            navigate('/faculty/availability/saved', {
                state: {
                    slot: result.slot || form,
                    feedback: id ? 'Availability slot updated.' : 'Availability slot published.',
                },
            });
        } finally {
            setSubmitting(false);
        }
    }

    if (id && (!slot || slot.facultyId !== user.id)) {
        return <MissingRecord availability />;
    }

    const occupied = id ? holderOf(id) : null;
    const hasHistory = Boolean(id && appointments.some(function (a) { return a.slotId === id; }));

    return (
        <>
            <PageHead
                title={id ? 'Edit availability' : 'Create consultation availability'}
                subtitle="Set the date and time students can request."
            />
            <div className="toolbar">
                <Link to="/faculty/availability/slots">← Back to my availability</Link>
            </div>
            <div className="two-col">
                <form className="card" onSubmit={handleSubmit} noValidate>
                    <h2 className="section-title">Consultation schedule</h2>
                    {error && <div className="form-error" role="alert">{error}</div>}
                    <FormErrorSummary errors={errors} />
                    {occupied ? (
                        <div className="notice warn">
                            This slot is reserved. <Link to={`/faculty/consultations/${occupied.id}`}>View appointment</Link>
                        </div>
                    ) : hasHistory ? (
                        <div className="notice warn">
                            History retained. Slots referenced by past consultation records cannot be edited.
                        </div>
                    ) : (
                        <>
                            <Field
                                name="date"
                                error={errors.date}
                                label="Date"
                                type="date"
                                min={today}
                                required
                                value={form.date}
                                onChange={handleChange}
                            />
                            <div className="field-row">
                                <Field
                                    name="start"
                                    error={errors.start}
                                    label="Start time"
                                    type="time"
                                    required
                                    value={form.start}
                                    onChange={handleChange}
                                />
                                <Field
                                    name="end"
                                    error={errors.end}
                                    label="End time"
                                    type="time"
                                    required
                                    value={form.end}
                                    onChange={handleChange}
                                />
                            </div>
                            <Field name="mode" label="Consultation mode" as="select" value={form.mode} onChange={handleChange}>
                                <option value="in-person">In person</option>
                                <option value="online">Online</option>
                            </Field>
                            {errors.mode && <div className="field-error" role="alert">{errors.mode}</div>}
                            <div className="field-row">
                                <Field
                                    name="location"
                                    error={errors.location}
                                    label="Location / meeting details"
                                    required
                                    value={form.location}
                                    onChange={handleChange}
                                    maxLength={120}
                                />
                                {form.mode !== 'online' && (
                                    <Field
                                        name="campus"
                                        label="Campus"
                                        as="select"
                                        value={form.campus || 'Manila'}
                                        onChange={handleChange}
                                        error={errors.campus}
                                    >
                                        {CAMPUS_OPTIONS.map(function (campus) {
                                            return <option key={campus} value={campus}>{campus}</option>;
                                        })}
                                    </Field>
                                )}
                            </div>
                            <p className="muted small">One appointment per slot · 30-minute consultations.</p>
                            <div className="btn-row">
                                <button className="btn primary" type="submit" disabled={submitting}>
                                    {submitting ? 'Saving...' : (id ? 'Save changes' : 'Publish availability')}
                                </button>
                                <Link className="btn" to="/faculty/availability/slots">Cancel</Link>
                            </div>
                        </>
                    )}
                </form>
                <aside className="card tint">
                    <h2>Keep availability current</h2>
                    <p className="faculty-spaced">
                        Students see published dates and time slots when they browse your profile. Changes are reflected in their availability view.
                    </p>
                    <p className="muted small">Review any existing appointment before changing an occupied slot.</p>
                </aside>
            </div>
        </>
    );
}

export default SlotFormPage;
