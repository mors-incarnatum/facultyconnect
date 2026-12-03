import { useEffect, useState } from 'react';
import { getJson } from '../../utils/api.js';
import { isSafeRecordId } from '../../utils/validation.js';

const EMPTY_ELIGIBILITY = {
    classConflict: null,
    studentConflict: false,
    consultationTypes: [],
    eligibleCourseSections: [],
};

function resolveEligibility(data) {
    return {
        classConflict: data.classConflict || null,
        studentConflict: Boolean(data.studentConflict),
        consultationTypes: Array.isArray(data.consultationTypes) ? data.consultationTypes : [],
        eligibleCourseSections: Array.isArray(data.eligibleCourseSections) ? data.eligibleCourseSections : [],
    };
}

function reconcileDraft(previous, eligibility) {
    const allowedTypes = eligibility.consultationTypes;
    const sections = eligibility.eligibleCourseSections;
    const consultationType = allowedTypes.includes(previous.consultationType)
        ? previous.consultationType
        : (allowedTypes.length === 1 ? allowedTypes[0] : '');
    const courseSectionId = sections.some(function (section) { return section.id === previous.courseSectionId; })
        ? previous.courseSectionId
        : (sections.length === 1 ? sections[0].id : '');
    return Object.assign({}, previous, { consultationType: consultationType, courseSectionId: courseSectionId });
}

export default function useRequestSlotEligibility({ slotId, setForm, syncCheckedSlot, syncFacultyAvailability }) {
    const [checking, setChecking] = useState(true);
    const [checkError, setCheckError] = useState('');
    const [retryCheck, setRetryCheck] = useState(0);
    const [checkedSlotId, setCheckedSlotId] = useState(null);
    const [slotEligibility, setSlotEligibility] = useState(EMPTY_ELIGIBILITY);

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
            const query = new URLSearchParams({ slotId: slotId });
            const result = await getJson(`/getCheckSlot?${query}`, { signal: controller.signal });
            if (result.aborted) {
                return;
            }
            if (!result.ok || !result.data) {
                setCheckError(result.error || 'Unable to verify slot availability.');
            } else if (!result.data.slot) {
                setCheckError('This time is no longer available.');
            } else {
                const eligibility = resolveEligibility(result.data);
                setSlotEligibility(eligibility);
                setForm(function (previous) { return reconcileDraft(previous, eligibility); });
                syncCheckedSlot(result.data.slot, result.data.holder);

                const facultyId = result.data.slot.facultyId;
                const profile = await getJson(`/faculty/${encodeURIComponent(facultyId)}`, {
                    signal: controller.signal,
                });
                if (profile.aborted) {
                    return;
                }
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
    }, [slotId, retryCheck, setForm, syncCheckedSlot, syncFacultyAvailability]);

    return {
        checking: checking,
        checkError: checkError,
        retry: function () { setRetryCheck(function (count) { return count + 1; }); },
        checkedSlotId: checkedSlotId,
        slotEligibility: slotEligibility,
    };
}
