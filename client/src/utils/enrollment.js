import { fmtRange } from './format.js';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_CODES = {
    Sunday: 'Su',
    Monday: 'M',
    Tuesday: 'T',
    Wednesday: 'W',
    Thursday: 'H',
    Friday: 'F',
    Saturday: 'S',
};

export function weekdayOfIso(isoDate) {
    if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        return '';
    }
    const parts = isoDate.split('-').map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return WEEKDAYS[date.getDay()] || '';
}

export function formatSectionDays(days) {
    if (!Array.isArray(days) || !days.length) {
        return '';
    }
    return days.map(function (day) { return DAY_CODES[day] || day.slice(0, 3); }).join('');
}

export function getSectionMeetings(sec) {
    if (!sec) {
        return [];
    }
    if (Array.isArray(sec.meetings) && sec.meetings.length) {
        return sec.meetings;
    }
    return (Array.isArray(sec.days) ? sec.days : []).map(function (day) {
        return {
            day: day,
            start: sec.start,
            end: sec.end,
            mode: 'in-person',
            campus: sec.campus,
            room: sec.room,
        };
    });
}

export function formatSectionSchedule(sec) {
    if (!sec) {
        return '';
    }
    return getSectionMeetings(sec).map(function (meeting) {
        const day = DAY_CODES[meeting.day] || meeting.day;
        const range = meeting.start && meeting.end ? fmtRange(meeting.start, meeting.end) : '';
        const location = meeting.mode === 'online' ? 'Online' : [meeting.room, meeting.campus].filter(Boolean).join(' · ');
        return [day, range, location].filter(Boolean).join(' · ');
    }).join('; ');
}

export function getEnrolledSections(student, allSections, overrideTerm) {
    if (!student || !Array.isArray(student.enrolledSectionIds) || !student.enrolledSectionIds.length) {
        return [];
    }
    const term = overrideTerm || student.enrolledTerm || '';
    const idSet = new Set(student.enrolledSectionIds);
    return (allSections || []).filter(function (sec) {
        if (!idSet.has(sec.id)) {
            return false;
        }
        return !term || sec.term === term;
    });
}

export function getAllowedFacultyIds(enrolledSections) {
    const seen = new Set();
    const ids = [];
    for (const sec of enrolledSections || []) {
        if (sec.facultyId && !seen.has(sec.facultyId)) {
            seen.add(sec.facultyId);
            ids.push(sec.facultyId);
        }
    }
    return ids;
}

export function findClassScheduleConflict(slot, enrolledSections) {
    if (!slot || !slot.date || !slot.start || !slot.end || !Array.isArray(enrolledSections) || !enrolledSections.length) {
        return null;
    }
    const dayName = weekdayOfIso(slot.date);
    if (!dayName) {
        return null;
    }
    for (const sec of enrolledSections) {
        const meetings = getSectionMeetings(sec);
        for (const meeting of meetings) {
            if (meeting.day === dayName && meeting.start < slot.end && slot.start < meeting.end) {
                return Object.assign({}, sec, {
                    start: meeting.start,
                    end: meeting.end,
                    conflictMeeting: meeting,
                });
            }
        }
    }
    return null;
}
