import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { isFutureSlot } from '../../utils/clock.js';
import { useAppointmentData, useClockState, useFacultyDirectory, useStudentWorkspace } from '../../hooks/useApp.js';
import PageHead from '../../components/PageHead.jsx';
import BookingStepper from '../../components/BookingStepper.jsx';
import { isRequestOpen } from '../../utils/presentation.js';
import useRequestSlotEligibility from './useRequestSlotEligibility.js';
import useRequestSubmission from './useRequestSubmission.js';
import RequestForm from './RequestForm.jsx';
import { RequestAvailabilityState, RequestSelectionState } from './RequestSlotState.jsx';

function createInitialDraft(state) {
    if (state && state.draft) {
        return {
            subject: state.draft.subject || '',
            topic: state.draft.topic || '',
            description: state.draft.description || '',
            consultationType: state.draft.consultationType || '',
            courseSectionId: state.draft.courseSectionId || '',
        };
    }
    return { subject: '', topic: '', description: '', consultationType: '', courseSectionId: '' };
}

function RequestPage() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { state } = useLocation();
    const { now } = useClockState();
    const { getSlot } = useAppointmentData();
    const { getFaculty } = useFacultyDirectory();
    const {
        isAvailable, createAppointment, syncCheckedSlot, syncFacultyAvailability,
        findClassConflict,
    } = useStudentWorkspace();
    const slotId = params.get('slot');
    const slot = getSlot(slotId);
    const f = slot
        ? getFaculty(slot.facultyId)
        : null;
    const [form, setForm] = useState(function () {
        return createInitialDraft(state);
    });
    const eligibility = useRequestSlotEligibility({
        slotId: slotId,
        setForm: setForm,
        syncCheckedSlot: syncCheckedSlot,
        syncFacultyAvailability: syncFacultyAvailability,
    });
    const {
        checking, checkError, retry: retryCheck, checkedSlotId, slotEligibility,
    } = eligibility;
    const closed = slot ? !isFutureSlot(slot, now) || !isRequestOpen(slot, now) : false;
    const hasValidType = slotEligibility.consultationTypes.includes(form.consultationType);
    const draftState = Object.assign({}, state, { draft: form });
    const submission = useRequestSubmission({
        form: form,
        slot: slot,
        closed: closed,
        hasValidType: hasValidType,
        draftState: draftState,
        createAppointment: createAppointment,
        navigate: navigate,
    });
    const { errors, submitError, submitting, submitAttempt } = submission;

    useEffect(function () {
        setForm(createInitialDraft(state));
        submission.clearFeedback();
    }, [slotId]);

    function handleChange(event) {
        const { name, value } = event.target;
        setForm(function (prev) {
            return Object.assign({}, prev, { [name]: value });
        });
        submission.clearFieldFeedback(name);
    }

    if (checking || checkedSlotId !== slotId || checkError) {
        return <RequestAvailabilityState checking={checking} checkError={checkError} retry={retryCheck} />;
    }

    if (!slot || !f) {
        return <RequestSelectionState />;
    }

    const taken = !isAvailable(slot);
    const canSelectType = slotEligibility.consultationTypes.length > 0;
    const classConflict = slotEligibility.classConflict || findClassConflict(slot);
    const conflictMeeting = classConflict && (classConflict.conflictMeeting || classConflict.meeting || classConflict);
    const conflictHasRange = Boolean(conflictMeeting && conflictMeeting.start && conflictMeeting.end);
    const studentConflict = slotEligibility.studentConflict;
    const changeTime = `/student/faculty/calendar?faculty=${slot.facultyId}&slot=${slot.id}`;
    const backTo = (state && state.returnTo) || `/student/faculty/${slot.facultyId}`;
    const facultyMeta = [f.rank, f.department].filter(Boolean).join(' · ');

    return (
        <>
            <PageHead title="Request a consultation" subtitle="Review your selected time and specify your consultation topic." />
            <BookingStepper />
            <RequestForm
                form={form}
                errors={errors}
                submitAttempt={submitAttempt}
                submitError={submitError}
                closed={closed}
                taken={taken}
                canSelectType={canSelectType}
                changeTime={changeTime}
                draftState={draftState}
                consultationTypes={slotEligibility.consultationTypes}
                eligibleCourseSections={slotEligibility.eligibleCourseSections}
                handleChange={handleChange}
                classConflict={classConflict}
                conflictMeeting={conflictMeeting}
                conflictHasRange={conflictHasRange}
                studentConflict={studentConflict}
                submitting={submitting}
                hasValidType={hasValidType}
                backTo={backTo}
                onSubmit={submission.submitRequest}
                faculty={f}
                slot={slot}
                facultyMeta={facultyMeta}
            />
        </>
    );
}

export default RequestPage;
