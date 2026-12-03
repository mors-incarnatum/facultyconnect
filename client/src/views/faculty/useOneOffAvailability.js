import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addMinutes, fmtShort } from '../../utils/format.js';
import { defaultSlotDateTime } from '../../utils/clock.js';
import { normalizeFieldErrors } from '../../utils/validation.js';
import { clearRelatedSlotErrors, validateSlotForm } from './slotFormValidation.js';

function createDefaultSlotForm(today, location, campus, now) {
    const suggested = defaultSlotDateTime(today, now);
    return {
        date: suggested.date,
        start: suggested.start,
        end: addMinutes(suggested.start, 30),
        mode: 'in-person',
        location: location || '',
        campus: campus || 'Manila',
    };
}

export default function useOneOffAvailability({
    today,
    now,
    defaultLocation,
    defaultCampus,
    saveFacultySlot,
    hasAddTrigger,
    clearAddUrlTrigger,
}) {
    const navigate = useNavigate();
    const [showAddModal, setShowAddModal] = useState(hasAddTrigger);
    const [slotForm, setSlotForm] = useState(function () {
        return createDefaultSlotForm(today, defaultLocation, defaultCampus, now);
    });
    const [slotError, setSlotError] = useState('');
    const [slotErrors, setSlotErrors] = useState({});
    const [slotSubmitAttempt, setSlotSubmitAttempt] = useState(0);
    const [submittingSlot, setSubmittingSlot] = useState(false);

    useEffect(function () {
        if (hasAddTrigger) {
            setSlotForm(createDefaultSlotForm(today, defaultLocation, defaultCampus, now));
            setSlotError('');
            setSlotErrors({});
            setShowAddModal(true);
        }
    }, [hasAddTrigger]);

    function openAddModal() {
        setSlotForm(createDefaultSlotForm(today, defaultLocation, defaultCampus, now));
        setSlotError('');
        setSlotErrors({});
        setShowAddModal(true);
    }

    function closeAddModal() {
        setShowAddModal(false);
        setSlotError('');
        setSlotErrors({});
        clearAddUrlTrigger();
    }

    function changeSlot(event) {
        const { name, value } = event.target;
        setSlotForm(function (prev) {
            const next = Object.assign({}, prev, { [name]: value });
            if (name === 'mode') {
                if (value === 'online') {
                    next.campus = '';
                } else {
                    next.campus = prev.campus || defaultCampus || 'Manila';
                }
            }
            if (name === 'start') next.end = addMinutes(value, 30);
            return next;
        });
        setSlotError('');
        setSlotErrors(function (prev) { return clearRelatedSlotErrors(prev, name); });
    }

    async function saveOneOffSlot(event) {
        event.preventDefault();
        if (submittingSlot) return;
        const validationErrors = validateSlotForm(slotForm, { today, now, isNew: true, fromModal: true });
        if (Object.keys(validationErrors).length) {
            setSlotSubmitAttempt(function (count) { return count + 1; });
            setSlotErrors(validationErrors);
            setSlotError('');
            return;
        }
        setSlotErrors({});
        setSubmittingSlot(true);
        try {
            const result = await saveFacultySlot(slotForm);
            if (!result.ok) {
                const serverErrors = normalizeFieldErrors(result.fieldErrors);
                if (Object.keys(serverErrors).length) {
                    setSlotSubmitAttempt(function (count) { return count + 1; });
                    setSlotErrors(serverErrors);
                } else {
                    setSlotError(result.error);
                }
                return;
            }
            setShowAddModal(false);
            navigate('/faculty/availability/saved', {
                state: {
                    slot: result.slot || slotForm,
                    feedback: `Availability slot added for ${fmtShort(slotForm.date)} · ${slotForm.start} – ${slotForm.end}.`,
                },
            });
        } finally {
            setSubmittingSlot(false);
        }
    }

    return {
        showAddModal,
        slotForm,
        slotError,
        slotErrors,
        slotSubmitAttempt,
        submittingSlot,
        openAddModal,
        closeAddModal,
        changeSlot,
        saveOneOffSlot,
    };
}
