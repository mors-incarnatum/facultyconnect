import { useEffect, useState } from 'react';
import { getJson } from '../../utils/api.js';
import { isSafeRecordId } from '../../utils/validation.js';
import { isSuccessfulProfileResponse } from '../../utils/publicAccountRequests.js';

const EMPTY_ELIGIBILITY = {
    classConflict: null,
    studentConflict: false,
    consultationTypes: [],
    eligibleCourseSections: [],
};

function resolveEligibility(data) {
    let consultationTypes = [];
    if (Array.isArray(data.consultationTypes)) {
        consultationTypes = data.consultationTypes;
    }
    let eligibleCourseSections = [];
    if (Array.isArray(data.eligibleCourseSections)) {
        eligibleCourseSections = data.eligibleCourseSections;
    }
    return {
        classConflict: data.classConflict || null,
        studentConflict: Boolean(data.studentConflict),
        consultationTypes: consultationTypes,
        eligibleCourseSections: eligibleCourseSections,
    };
}

function reconcileDraft(previous, eligibility) {
    const allowedTypes = eligibility.consultationTypes;
    const sections = eligibility.eligibleCourseSections;
    let consultationType = '';
    if (allowedTypes.includes(previous.consultationType)) {
        consultationType = previous.consultationType;
    } else if (allowedTypes.length === 1) {
        consultationType = allowedTypes[0];
    }
    let courseSectionId = '';
    if (sections.some(function (section) { return section.id === previous.courseSectionId; })) {
        courseSectionId = previous.courseSectionId;
    } else if (sections.length === 1) {
        courseSectionId = sections[0].id;
    }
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
                if (!isSuccessfulProfileResponse(profile)) {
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
