import {
    CAMPUSES,
    CLASS_INTERVALS,
    CLASS_MODALITIES,
    MAX_CLASS_ROWS,
    MEETING_DAY_PAIRS,
    findIntervalByValue,
    findClassScheduleConflict,
    normalizeClassRow,
} from '../../../shared/classSchedulePolicy.mjs';

export function getClassIntervalConflicts(draft, classes, editingIndex) {
    const occupiedEntries = classes.filter(function (_entry, index) { return index !== editingIndex; });
    return new Map(CLASS_INTERVALS.map(function (item) {
        let conflict = null;
        if (draft.meetingDays) {
            conflict = findClassScheduleConflict({
                meetingDays: draft.meetingDays,
                startTime: item.start,
                endTime: item.end,
            }, occupiedEntries);
        }
        return [item.value, conflict];
    }));
}

export function clearClassDraftFieldErrors(errors, changedField) {
    let intervalError = '';
    if (changedField === 'meetingDays') {
        intervalError = errors.interval;
    }
    if (!errors[changedField] && !intervalError) return errors;
    const next = Object.assign({}, errors);
    delete next[changedField];
    if (changedField === 'meetingDays') delete next.interval;
    return next;
}

function normalizeDraft(draft) {
    return {
        courseCode: draft.courseCode.trim().toUpperCase(),
        section: draft.section.trim().toUpperCase(),
        meetingDays: draft.meetingDays.trim().toUpperCase(),
        interval: findIntervalByValue(draft.interval),
        mode: draft.mode.trim().toLowerCase(),
        campus: draft.campus.trim(),
        room: draft.room.trim(),
    };
}

function getCourseIdentityErrors(fields) {
    const errors = {};
    if (!fields.courseCode || fields.courseCode.length > 24) {
        errors.courseCode = 'Enter a course code (1 to 24 characters).';
    }
    if (!fields.section || fields.section.length > 24) {
        errors.section = 'Enter a section (1 to 24 characters).';
    }
    return errors;
}

function getMeetingDetailErrors(fields) {
    const errors = {};
    if (!MEETING_DAY_PAIRS.some(function (pair) { return pair.value === fields.meetingDays; })) {
        errors.meetingDays = 'Choose MH or TF.';
    }
    if (!fields.interval) errors.interval = 'Choose one of the listed time intervals.';
    if (!CLASS_MODALITIES.some(function (item) { return item.value === fields.mode; })) {
        errors.mode = 'Choose a modality.';
    }
    if (!CAMPUSES.includes(fields.campus)) errors.campus = 'Choose Manila or Laguna.';
    return errors;
}

function getRoomError(fields) {
    if (!fields.room || fields.room.length > 60) {
        return { room: 'Enter a room or meeting place (1 to 60 characters).' };
    }
    return {};
}

function getCandidate(fields) {
    return normalizeClassRow({
        courseCode: fields.courseCode,
        section: fields.section,
        meetingDays: fields.meetingDays,
        startTime: fields.interval.start,
        endTime: fields.interval.end,
        mode: fields.mode,
        campus: fields.campus,
        room: fields.room,
    });
}

function getValidationFailure(fieldErrors, message) {
    return { ok: false, fieldErrors, message };
}

export function validateClassDraft(draft, classes, editingIndex) {
    const fields = normalizeDraft(draft);
    const errors = Object.assign(
        getCourseIdentityErrors(fields),
        getMeetingDetailErrors(fields),
        getRoomError(fields)
    );
    if (Object.keys(errors).length) {
        return getValidationFailure(errors, 'Complete all class details using valid values before saving this class.');
    }

function isDuplicateClassEntry(entry, index, editingIndex, candidate) {
    if (index === editingIndex) {
        return false;
    }
    if (entry.courseCode.toUpperCase() !== candidate.courseCode) {
        return false;
    }
    return entry.section.toUpperCase() === candidate.section;
}

    const candidate = getCandidate(fields);
    const duplicate = classes.some(function (entry, index) {
        return isDuplicateClassEntry(entry, index, editingIndex, candidate);
    });
    if (duplicate) {
        return getValidationFailure(
            { courseCode: 'Already listed.', section: 'Already listed.' },
            'That course code and section are already listed.'
        );
    }
    if (editingIndex === null && classes.length >= MAX_CLASS_ROWS) {
        return getValidationFailure({}, `You can list at most ${MAX_CLASS_ROWS} classes.`);
    }
    return { ok: true, candidate };
}
