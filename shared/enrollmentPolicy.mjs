// Shared enrollment, section lookup, and class-conflict policy for browser and server.

const WEEKDAYS = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseUtcCalendarDate(isoDate) {
    if (typeof isoDate !== 'string' || !ISO_DATE_PATTERN.test(isoDate)) {
        return null;
    }
    const date = new Date(`${isoDate}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) {
        return null;
    }
    return date;
}

export function weekdayOfIso(isoDate) {
    const date = parseUtcCalendarDate(isoDate);
    if (!date) {
        return '';
    }
    return WEEKDAYS[date.getUTCDay()] || '';
}

export function getSectionMeetings(sec) {
    if (!sec || !Array.isArray(sec.meetings)) {
        return [];
    }
    return sec.meetings;
}

function hasEnrollmentIds(student) {
    return Boolean(
        student
        && Array.isArray(student.enrolledSectionIds)
        && student.enrolledSectionIds.length > 0
    );
}

export function getEnrolledSections(student, allSections, overrideTerm) {
    if (!hasEnrollmentIds(student)) {
        return [];
    }
    const term = overrideTerm || student.enrolledTerm || '';
    const idSet = new Set(student.enrolledSectionIds);
    return (allSections || []).filter((sec) => {
        return Boolean(sec && idSet.has(sec.id) && (!term || sec.term === term));
    });
}

export function getAllowedFacultyIds(enrolledSections) {
    const seen = new Set();
    const ids = [];
    for (const sec of enrolledSections || []) {
        const fid = sec && sec.facultyId;
        if (fid && !seen.has(fid)) {
            seen.add(fid);
            ids.push(fid);
        }
    }
    return ids;
}

export function slotMatchesSectionDay(meeting, dayName) {
    return Boolean(meeting && dayName && meeting.day === dayName);
}

export function intervalsOverlap(a, b) {
    return Boolean(a && b && a.start < b.end && b.start < a.end);
}

function isValidSlotWindow(slot) {
    return Boolean(slot && slot.date && slot.start && slot.end);
}

function toConflictSection(sec, meeting) {
    let plainSection = sec;
    if (sec && typeof sec.toObject === 'function') {
        plainSection = sec.toObject();
    }
    return Object.assign({}, plainSection, {
        start: meeting.start,
        end: meeting.end,
        conflictMeeting: meeting,
    });
}

function findSectionConflict(sec, dayName, slot) {
    const meeting = getSectionMeetings(sec).find((candidate) => (
        slotMatchesSectionDay(candidate, dayName) && intervalsOverlap(candidate, slot)
    ));
    if (!meeting) {
        return null;
    }
    return toConflictSection(sec, meeting);
}

export function findClassScheduleConflict(slot, enrolledSections) {
    if (!isValidSlotWindow(slot)) {
        return null;
    }
    if (!Array.isArray(enrolledSections) || enrolledSections.length === 0) {
        return null;
    }
    const dayName = weekdayOfIso(slot.date);
    if (!dayName) {
        return null;
    }
    for (const sec of enrolledSections) {
        const conflict = findSectionConflict(sec, dayName, slot);
        if (conflict) {
            return conflict;
        }
    }
    return null;
}
