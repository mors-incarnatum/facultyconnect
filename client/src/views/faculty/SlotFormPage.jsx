import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuthState, useAppointmentData, useClockState, useFacultyWorkspace } from '../../hooks/useApp.js';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import MissingRecord from '../../components/MissingRecord.jsx';
import { AUTO_DECLINE_HOURS, CAMPUS_OPTIONS, isRequestOpen } from '../../utils/presentation.js';
import { addMinutes, minutesBetween } from '../../utils/format.js';
import { defaultSlotDateTime, slotTime } from '../../utils/clock.js';
import FormErrorSummary from '../../components/FormErrorSummary.jsx';
import { isCalendarDate, normalizeFieldErrors, slotSameDayError, validateText } from '../../utils/validation.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function buildInitialForm(slot, today, user, now) {
    if (slot) {
        return Object.assign({}, slot, {
            location: slot.location || '',
            campus: slot.campus || '',
        });
    }
    const suggested = defaultSlotDateTime(today, now);
    return {
        date: suggested.date,
        start: suggested.start,
        end: addMinutes(suggested.start, 30),
        mode: 'in-person',
        location: (user && user.office) || '',
        campus: (user && user.campus) || 'Manila',
    };
}

function validateSlotForm(form, today, now, isNew) {
    const newErrors = {};
    if (!isCalendarDate(form.date)) {
        newErrors.date = 'Enter a valid date.';
    } else if (form.date < today) {
        newErrors.date = 'Choose today or a future date.';
    }

    if (!newErrors.date && form.date === today && now instanceof Date && slotTime(form) <= now.getTime()) {
        newErrors.start = 'Choose a start time in the future.';
    }
    if (isNew && !newErrors.date && TIME_PATTERN.test(form.start || '')
        && now instanceof Date && !isRequestOpen(form, now)) {
        newErrors.start = `Choose a time more than ${AUTO_DECLINE_HOURS} hours away.`;
    }

    if (!form.start || !TIME_PATTERN.test(form.start)) {
        newErrors.start = 'Enter a valid start time.';
    }
    if (!form.end || !TIME_PATTERN.test(form.end)) {
        newErrors.end = 'Enter a valid end time.';
    }
    const sameDayError = slotSameDayError(form.start);
    if (sameDayError) newErrors.end = sameDayError;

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
    if (/end|duration|30.?minute/i.test(message)) {
        return 'end';
    }
    if (/campus/i.test(message)) {
        return 'campus';
    }
    if (/mode|online|in-person/i.test(message)) {
        return 'mode';
    }
    return '';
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
    const { today, now } = useClockState();
    const { user } = useAuthState();
    const { appointments, getSlot, holderOf } = useAppointmentData();
    const { saveFacultySlot } = useFacultyWorkspace();
    const navigate = useNavigate();
    const slot = id ? getSlot(id) : null;
    const [form, setForm] = useState(function () {
        return buildInitialForm(slot, today, user, now);
    });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const formResetKey = `${id || 'new'}:${slot?.id || ''}`;

    useEffect(function () {
        setForm(buildInitialForm(slot, today, user, now));
        setError('');
        setErrors({});
    }, [formResetKey]);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            const next = Object.assign({}, prev, { [name]: value });
            if (name === 'mode') {
                next.campus = value === 'online' ? '' : (prev.campus || (user && user.campus) || 'Manila');
            }
            if (name === 'start') next.end = addMinutes(value, 30);
            return next;
        });
        setErrors(function (prev) {
            const next = Object.assign({}, prev);
            delete next[name];
            if (name === 'date') delete next.start;
            if (name === 'start') delete next.end;
            if (name === 'mode') delete next.campus;
            return next;
        });
        setError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        const formElement = event.currentTarget;
        const nextErrors = validateSlotForm(form, today, now, !id);
        if (Object.keys(nextErrors).length > 0) {
            setSubmitAttempt(function (count) { return count + 1; });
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
                    setSubmitAttempt(function (count) { return count + 1; });
                    setErrors(serverErrors);
                    setError('');
                    focusInvalidField(formElement);
                    return;
                }
                const field = inferErrorField(result.error || '');
                setSubmitAttempt(function (count) { return count + 1; });
                if (field) {
                    setErrors({ [field]: result.error });
                    setError('');
                    focusInvalidField(formElement);
                } else {
                    setErrors({});
                    setError(result.error || 'Unable to save this time slot. Try again.');
                }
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
                    <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                    {occupied ? (
                        <div className="notice warn">
                            This slot is reserved. <Link to={`/faculty/consultations/${occupied.id}`}>View appointment</Link>
                        </div>
                    ) : hasHistory ? (
                        <div className="notice warn">
                            This slot has appointment history and cannot be edited.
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
                                    error={slotSameDayError(form.start) || errors.end}
                                    label="End time"
                                    type="time"
                                    required
                                    value={form.end}
                                    onChange={handleChange}
                                />
                            </div>
                            <Field name="mode" label="Consultation mode" as="select" value={form.mode} onChange={handleChange} error={errors.mode}>
                                <option value="in-person">In person</option>
                                <option value="online">Online</option>
                            </Field>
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
                                    {submitting ? 'Saving…' : (id ? 'Save changes' : 'Publish availability')}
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
