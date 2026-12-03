import { Link } from 'react-router-dom';
import { fmtRange } from '../../utils/format.js';
import { REQUEST_CLOSED_MESSAGE } from '../../utils/presentation.js';

function isRequestBlockedByOtherError(closed, submitError) {
    if (closed) {
        return true;
    }
    return Boolean(submitError);
}

function shouldShowTakenFeedback(taken, closed, submitError) {
    if (!taken) {
        return false;
    }
    return !isRequestBlockedByOtherError(closed, submitError);
}

function shouldShowNoTypeFeedback(canSelectType, closed, taken, submitError) {
    if (canSelectType) {
        return false;
    }
    if (taken) {
        return false;
    }
    return !isRequestBlockedByOtherError(closed, submitError);
}

function shouldShowConflictFeedback(hasConflict, closed, taken, submitError) {
    if (!hasConflict) {
        return false;
    }
    if (taken) {
        return false;
    }
    return !isRequestBlockedByOtherError(closed, submitError);
}

export function RequestAvailabilityFeedback({ closed, submitError, taken, canSelectType, changeTime, draftState }) {
    return (
        <>
            {(closed || submitError) && (
                <div className="form-error" role="alert">
                    {submitError || REQUEST_CLOSED_MESSAGE}{' '}
                    {(closed || submitError === REQUEST_CLOSED_MESSAGE) && (
                        <Link to={changeTime} state={draftState}>Choose another time</Link>
                    )}
                </div>
            )}
            {shouldShowTakenFeedback(taken, closed, submitError) && (
                <div className="form-error" role="alert">
                    This time is no longer available.{' '}
                    <Link to={changeTime} state={draftState}>Choose another time</Link>; your topic will be kept.
                </div>
            )}
            {shouldShowNoTypeFeedback(canSelectType, closed, taken, submitError) && (
                <div className="form-error" role="alert">
                    There are no consultation types you can request with this faculty member.{' '}
                    <Link to="/student/faculty">Find another faculty member</Link>.
                </div>
            )}
        </>
    );
}

export function RequestConflictFeedback({ classConflict, conflictMeeting, conflictHasRange, studentConflict, closed, taken, submitError, changeTime, draftState }) {
    let conflictRangeLabel = '';
    if (conflictHasRange) {
        conflictRangeLabel = ` (${fmtRange(conflictMeeting.start, conflictMeeting.end)})`;
    }

    return (
        <>
            {shouldShowConflictFeedback(classConflict, closed, taken, submitError) && (
                <div className="form-error" role="alert">
                    This consultation slot overlaps with your {classConflict.courseCode} ({classConflict.section}) class{conflictRangeLabel}.{' '}
                    <Link to={changeTime} state={draftState}>Choose another time</Link>.
                </div>
            )}
            {shouldShowConflictFeedback(studentConflict, closed, taken, submitError) && (
                <div className="form-error" role="alert">
                    You already have a consultation at this time.{' '}
                    <Link to="/student/appointments">Review your appointments</Link>.
                </div>
            )}
        </>
    );
}
