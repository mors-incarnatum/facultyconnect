import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { isFutureSlot } from '../../utils/clock.js';
import { useApp } from '../../hooks/useApp.js';
import Avatar from '../../components/Avatar.jsx';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import BookingStepper from '../../components/BookingStepper.jsx';
import { formatSlotLocation, isRequestOpen, modeLabel, REQUEST_CLOSED_MESSAGE } from '../../utils/presentation.js';
import { fmtLong, fmtRange } from '../../utils/format.js';
import { getJson } from '../../utils/api.js';
import FormErrorSummary from '../../components/FormErrorSummary.jsx';
import { validateText, normalizeFieldErrors, isSafeRecordId } from '../../utils/validation.js';

function createInitialDraft(state) {
    if (state && state.draft) {
        return {
            subject: state.draft.subject || '',
            topic: state.draft.topic || '',
            description: state.draft.description || '',
        };
    }
    return { subject: '', topic: '', description: '' };
}

function validateRequestForm(form) {
    const newErrors = {};
    const subjectError = validateText(form.subject, { required: true, max: 120 });
    const topicError = validateText(form.topic, { required: true, max: 160 });
    const descriptionError = validateText(form.description, { max: 1000 });
    if (subjectError) newErrors.subject = subjectError === 'This field is required.' ? 'Enter the subject or course for this consultation.' : subjectError;
    if (topicError) newErrors.topic = topicError === 'This field is required.' ? 'Enter a topic so your faculty member can prepare.' : topicError;
    if (descriptionError) newErrors.description = descriptionError;
    return newErrors;
}

function RequestPage() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { state } = useLocation();
    const {
        now, user, getSlot, getFaculty, isAvailable, createAppointment,
        syncCheckedSlot, syncFacultyAvailability, findClassConflict, allowedFacultyIds,
    } = useApp();
    const slotId = params.get('slot');
    const slot = getSlot(slotId);
    const f = slot ? getFaculty(slot.facultyId) : null;
    const [form, setForm] = useState(function () {
        return createInitialDraft(state);
    });
    const [errors, setErrors] = useState({});
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [checking, setChecking] = useState(true);
    const [checkError, setCheckError] = useState('');
    const [retryCheck, setRetryCheck] = useState(0);
    const [checkedSlotId, setCheckedSlotId] = useState(null);
    const [slotEligibility, setSlotEligibility] = useState({ isTermFaculty: true, classConflict: null });

    useEffect(function () {
        const controller = new AbortController();
        setChecking(true);
        setCheckError('');
        async function checkSlot() {
            if (!isSafeRecordId(slotId)) {
                setCheckError('Choose a valid consultation slot from faculty availability.');
                setChecking(false);
                return;
            }
            const queryObj = { slotId: slotId };
            const query = new URLSearchParams(queryObj);
            const res = await getJson(`/getCheckSlot?${query}`, { signal: controller.signal });
            if (res.aborted) return;
            if (!res.ok || !res.data) {
                setCheckError(res.error || 'Unable to verify slot availability.');
            } else if (!res.data.slot) {
                setCheckError('This time is no longer available.');
            } else {
                setSlotEligibility({
                    isTermFaculty: res.data.isTermFaculty !== false,
                    classConflict: res.data.classConflict || null,
                });
                syncCheckedSlot(res.data.slot, res.data.holder);
                const facultyId = res.data.slot.facultyId;
                const profile = await getJson(`/faculty/${encodeURIComponent(facultyId)}`, {
                    signal: controller.signal,
                });
                if (profile.aborted) return;
                if (!profile.ok || !profile.data || !profile.data.ok) {
                    setCheckError(profile.error || 'Unable to refresh availability.');
                } else {
                    syncFacultyAvailability(facultyId, profile.data);
                }
            }
            setCheckedSlotId(slotId);
            setChecking(false);
        }
        checkSlot();
        return function () { controller.abort(); };
    }, [slotId, retryCheck, syncCheckedSlot, syncFacultyAvailability]);

    useEffect(function () {
        setForm(createInitialDraft(state));
        setErrors({});
        setSubmitError('');
    }, [slotId]);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        setErrors(function (prev) {
            return Object.assign({}, prev, { [name]: '' });
        });
        setSubmitError('');
    }

    if (checking || checkedSlotId !== slotId || checkError) {
        return (
            <>
                <PageHead title="Request a consultation" subtitle={checkError || 'Checking availability...'} />
                {checking && <p className="muted" role="status" aria-busy="true">Checking current slot availability…</p>}
                {checkError && (
                    <div className="btn-row">
                        <button className="btn primary" type="button" onClick={function () { setRetryCheck(function (n) { return n + 1; }); }}>
                            Try again
                        </button>
                        <Link className="btn" to="/student/faculty">Find faculty</Link>
                    </div>
                )}
            </>
        );
    }

    if (!slot || !f) {
        return (
            <>
                <PageHead title="Request a consultation" subtitle="Choose a time first." />
                <Link className="btn primary" to="/student/faculty">Find faculty →</Link>
            </>
        );
    }

    const closed = !isFutureSlot(slot, now) || !isRequestOpen(slot, now);
    const taken = !isAvailable(slot);
    const notTermFaculty = !slotEligibility.isTermFaculty || (user && user.role === 'student' && !allowedFacultyIds.includes(slot.facultyId));
    const classConflict = slotEligibility.classConflict || findClassConflict(slot);
    const changeTime = `/student/faculty/calendar?faculty=${slot.facultyId}&slot=${slot.id}`;
    const backTo = (state && state.returnTo) || `/student/faculty/${slot.facultyId}`;
    const draftState = Object.assign({}, state, { draft: form });
    const courses = Array.isArray(f.courses) ? f.courses : [];
    const facultyMeta = [f.rank, f.department].filter(Boolean).join(' · ');

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        const formElement = event.currentTarget;
        const nextErrors = validateRequestForm(form);
        if (Object.keys(nextErrors).length > 0) {
            setErrors(nextErrors);
            requestAnimationFrame(function () {
                const invalidEl = formElement.querySelector('[aria-invalid="true"]');
                if (invalidEl) {
                    invalidEl.focus();
                }
            });
            return;
        }
        if (closed) {
            setSubmitError(REQUEST_CLOSED_MESSAGE);
            return;
        }

        setSubmitting(true);
        setSubmitError('');
        try {
            const res = await createAppointment({
                slotId: slot.id,
                subject: form.subject.trim(),
                topic: form.topic.trim(),
                description: form.description.trim(),
            });
            if (res.reason === 'closed') {
                setSubmitError(REQUEST_CLOSED_MESSAGE);
                return;
            }
            if (res.reason === 'conflict') {
                navigate(`/student/booking-conflict?slot=${slot.id}`, { state: draftState });
                return;
            }
            if (!res.ok) {
                const serverErrors = normalizeFieldErrors(res.fieldErrors);
                if (Object.keys(serverErrors).length) {
                    setErrors(serverErrors);
                    return;
                }
                setSubmitError(res.error || 'Unable to submit consultation request. Please try again.');
                return;
            }
            navigate(`/student/request/submitted/${res.id}`);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <>
            <PageHead title="Request a consultation" subtitle="Review your selected time and specify your consultation topic." />
            <BookingStepper />
            <div className="two-col request-workspace">
                <form className="card request-form" onSubmit={handleSubmit} noValidate>
                    <h2>What would you like to discuss?</h2>
                    <FormErrorSummary errors={errors} />

                    {(closed || submitError) && (
                        <div className="form-error" role="alert">
                            {submitError || REQUEST_CLOSED_MESSAGE}{' '}
                            {(closed || submitError === REQUEST_CLOSED_MESSAGE) && (
                                <Link to={changeTime} state={draftState}>Choose another time</Link>
                            )}
                        </div>
                    )}
                    {taken && !closed && !submitError && (
                        <div className="form-error" role="alert">
                            This time is no longer available.{' '}
                            <Link to={changeTime} state={draftState}>Choose another time</Link>; your topic will be kept.
                        </div>
                    )}
                    {notTermFaculty && !closed && !taken && !submitError && (
                        <div className="form-error" role="alert">
                            You can only request consultations with faculty teaching your enrolled courses for this term.{' '}
                            <Link to="/student/courses">Review your term schedule</Link>.
                        </div>
                    )}
                    {classConflict && !notTermFaculty && !closed && !taken && !submitError && (
                        <div className="form-error" role="alert">
                            This consultation slot overlaps with your {classConflict.courseCode} ({classConflict.section}) class ({fmtRange(classConflict.start, classConflict.end)}).{' '}
                            <Link to={changeTime} state={draftState}>Choose another time</Link>.
                        </div>
                    )}
                    <Field
                        name="subject"
                        required
                        error={errors.subject}
                        label="Subject / course"
                        value={form.subject}
                        onChange={handleChange}
                        list="courses"
                        placeholder="CCDSALG · Data Structures and Algorithms"
                        maxLength={120}
                    />
                    <datalist id="courses">
                        {courses.map(function (c) {
                            return <option key={c} value={c} />;
                        })}
                    </datalist>
                    <Field
                        name="topic"
                        required
                        error={errors.topic}
                        label="Consultation topic"
                        value={form.topic}
                        onChange={handleChange}
                        placeholder="Help understanding recursion"
                        maxLength={200}
                    />
                    <Field
                        name="description"
                        label="Preparation notes (optional)"
                        as="textarea"
                        value={form.description}
                        onChange={handleChange}
                        placeholder="Share what you have tried and what you would like to cover."
                        maxLength={1000}
                    />
                    <p className="muted small">
                        Submitting reserves this slot. Your meeting is confirmed after the faculty approves your request, which must happen at least 24 hours before the consultation, or the request is automatically declined.
                    </p>
                    <div className="btn-row">
                        <button
                            className="btn primary"
                            type="submit"
                            disabled={taken || closed || notTermFaculty || Boolean(classConflict) || submitting}
                        >
                            {submitting ? 'Submitting...' : 'Submit request →'}
                        </button>
                        <Link className="btn" to={backTo} state={draftState}>Back to Availability</Link>
                    </div>
                </form>
                <aside className="card preview request-preview">
                    <div className="eyebrow">Your selected time</div>
                    <div style={{ margin: '14px 0' }}><Avatar person={f} size="lg" /></div>
                    <h3 style={{ fontSize: 24, margin: '0 0 4px' }}>{f.name}</h3>
                    {f.pronouns && <p className="muted small">{f.pronouns}</p>}
                    {facultyMeta && <p className="muted" style={{ margin: '2px 0 10px' }}>{facultyMeta}</p>}
                    {f.consultationTip && (
                        <div className="profile-tip" style={{ margin: '10px 0', fontSize: 12, padding: '8px 10px' }}>
                            <div><strong>Prep tip:</strong> {f.consultationTip}</div>
                        </div>
                    )}
                    <hr className="divider" />
                    <div className="when-big" style={{ marginTop: 0 }}>{fmtLong(slot.date)}</div>
                    <div className="time-big">{fmtRange(slot.start, slot.end)}</div>
                    <p className="muted" style={{ marginBottom: 16 }}>
                        {modeLabel(slot)} · 30 minutes<br />{formatSlotLocation(slot)}
                    </p>
                    <Link className="btn block" to={changeTime} state={draftState}>Change time</Link>
                </aside>
            </div>
        </>
    );
}

export default RequestPage;
