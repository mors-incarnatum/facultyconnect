import { useEffect, useState } from 'react';
import { useClockState, useFeedback, useStudentWorkspace } from '../hooks/useApp.js';
import { canManageAppointment } from '../utils/presentation.js';
import Modal from './Modal.jsx';
import FormErrorSummary from './FormErrorSummary.jsx';
import { AppointmentActions, AppointmentFields } from './AppointmentDialogSections.jsx';
import { performAppointmentSubmission, validateSubmission } from './appointmentDialogSubmission.js';

function initialForm(appointment) {
    return {
        subject: appointment?.subject || '',
        topic: appointment?.topic || '',
        description: appointment?.description || '',
    };
}

function submitButtonLabel(editing, submitting) {
    if (submitting) {
        if (editing) {
            return 'Saving…';
        }
        return 'Cancelling…';
    }
    if (editing) {
        return 'Save changes';
    }
    return 'Yes, cancel consultation';
}

function dialogPresentation(editing, facultyName) {
    if (editing) {
        return {
            title: 'Edit consultation topic',
            description: `Update details for your upcoming consultation with ${facultyName}.`,
            className: 'topic-dialog',
        };
    }
    return {
        title: 'Cancel consultation?',
        description: 'Are you sure? This frees up the slot for other students. You can request another time afterwards.',
        className: 'cancel-dialog',
    };
}

function AppointmentDialog({ appointment, mode, onClose, onSaved }) {
    const { now } = useClockState();
    const { updateTopic, cancelAppointment } = useStudentWorkspace();
    const { setFeedback } = useFeedback();
    const [form, setForm] = useState(function () { return initialForm(appointment); });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitAttempt, setSubmitAttempt] = useState(0);
    const [submitting, setSubmitting] = useState(false);

    useEffect(function () {
        setForm(initialForm(appointment));
        setError('');
        setErrors({});
    }, [appointment?.id]);

    if (!appointment) {
        return null;
    }

    const editing = mode === 'edit';
    const editable = canManageAppointment(appointment, appointment.slot, now);
    const isCourseSpecific = appointment.consultationType === 'course-specific';
    const facultyName = appointment.faculty?.name || 'your faculty member';
    const presentation = dialogPresentation(editing, facultyName);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (previous) {
            return Object.assign({}, previous, { [name]: value });
        });
        setErrors(function (previous) {
            const next = Object.assign({}, previous);
            delete next[name];
            return next;
        });
        setError('');
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) {
            return;
        }
        if (!validateSubmission({
            editable,
            editing,
            form,
            isCourseSpecific,
            setError,
            setErrors,
            setSubmitAttempt,
        })) {
            return;
        }
        await performAppointmentSubmission({
            editing,
            appointment,
            form,
            isCourseSpecific,
            actions: { updateTopic, cancelAppointment },
            setSubmitting,
            setError,
            setErrors,
            setSubmitAttempt,
            setFeedback,
            onSaved,
            mode,
        });
    }

    let handleClose = onClose;
    if (submitting) {
        handleClose = function () {};
    }

    return (
        <Modal
            title={presentation.title}
            description={presentation.description}
            className={presentation.className}
            onClose={handleClose}
        >
            <form onSubmit={handleSubmit} noValidate>
                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                {error && <p className="form-error" role="alert">{error}</p>}
                {!editable && (
                    <p className="notice warn">
                        Changes are available only before a pending or confirmed consultation starts.
                    </p>
                )}
                {editing && (
                    <AppointmentFields
                        appointment={appointment}
                        form={form}
                        errors={errors}
                        editable={editable}
                        submitting={submitting}
                        isCourseSpecific={isCourseSpecific}
                        onChange={handleChange}
                    />
                )}
                <AppointmentActions
                    appointment={appointment}
                    editing={editing}
                    editable={editable}
                    submitting={submitting}
                    onClose={onClose}
                    label={submitButtonLabel(editing, submitting)}
                />
            </form>
        </Modal>
    );
}

export default AppointmentDialog;
