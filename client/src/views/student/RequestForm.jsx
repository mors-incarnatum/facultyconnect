import { Link } from 'react-router-dom';
import FormErrorSummary from '../../components/FormErrorSummary.jsx';
import { AUTO_DECLINE_HOURS } from '../../utils/presentation.js';
import { RequestTypeFields, RequestTopicFields } from './RequestFields.jsx';
import RequestPreview from './RequestPreview.jsx';
import { RequestAvailabilityFeedback, RequestConflictFeedback } from './RequestFeedback.jsx';

export default function RequestForm({
    form, errors, submitAttempt, submitError, closed, taken, canSelectType,
    changeTime, draftState, consultationTypes, eligibleCourseSections,
    handleChange, classConflict, conflictMeeting, conflictHasRange,
    studentConflict, submitting, hasValidType, backTo, onSubmit, faculty,
    slot, facultyMeta,
}) {
    let submitLabel = 'Submit request →';
    if (submitting) {
        submitLabel = 'Submitting…';
    }

    return (
        <div className="two-col request-workspace">
            <form className="card request-form" onSubmit={onSubmit} noValidate>
                <h2>What would you like to discuss?</h2>
                <FormErrorSummary errors={errors} submitAttempt={submitAttempt} />
                <RequestAvailabilityFeedback
                    closed={closed}
                    submitError={submitError}
                    taken={taken}
                    canSelectType={canSelectType}
                    changeTime={changeTime}
                    draftState={draftState}
                />
                <RequestTypeFields
                    form={form}
                    errors={errors}
                    handleChange={handleChange}
                    consultationTypes={consultationTypes}
                    eligibleCourseSections={eligibleCourseSections}
                />
                <RequestConflictFeedback
                    classConflict={classConflict}
                    conflictMeeting={conflictMeeting}
                    conflictHasRange={conflictHasRange}
                    studentConflict={studentConflict}
                    closed={closed}
                    taken={taken}
                    submitError={submitError}
                    changeTime={changeTime}
                    draftState={draftState}
                />
                <RequestTopicFields form={form} errors={errors} handleChange={handleChange} />
                <p className="muted small">
                    Submitting holds this slot. Faculty must approve at least {AUTO_DECLINE_HOURS} hours before the consultation. Pending requests are automatically declined.
                </p>
                <div className="btn-row">
                    <button
                        className="btn primary"
                        type="submit"
                        disabled={taken || closed || Boolean(classConflict) || studentConflict || submitting || !hasValidType}
                    >
                        {submitLabel}
                    </button>
                    <Link className="btn" to={backTo} state={draftState}>Back to availability</Link>
                </div>
            </form>
            <RequestPreview
                faculty={faculty}
                slot={slot}
                facultyMeta={facultyMeta}
                changeTime={changeTime}
                draftState={draftState}
            />
        </div>
    );
}
