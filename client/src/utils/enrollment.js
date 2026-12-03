import { fmtRange } from './format.js';
import {
    weekdayOfIso,
    getSectionMeetings,
    getEnrolledSections,
    getAllowedFacultyIds,
    findClassScheduleConflict,
} from '../../../shared/enrollmentPolicy.mjs';

export {
    weekdayOfIso,
    getSectionMeetings,
    getEnrolledSections,
    getAllowedFacultyIds,
    findClassScheduleConflict,
};

const DAY_CODES = {
    Sunday: 'Su',
    Monday: 'M',
    Tuesday: 'T',
    Wednesday: 'W',
    Thursday: 'H',
    Friday: 'F',
    Saturday: 'S',
};

function formatMeetingLocation(meeting) {
    if (meeting.mode === 'online') {
        return 'Online';
    }
    return [meeting.room, meeting.campus].filter(Boolean).join(' · ');
}

function formatMeetingLine(meeting) {
    const day = DAY_CODES[meeting.day] || meeting.day;
    let range = '';
    if (meeting.start && meeting.end) {
        range = fmtRange(meeting.start, meeting.end);
    }
    return [day, range, formatMeetingLocation(meeting)].filter(Boolean).join(' · ');
}

export function formatSectionDays(days) {
    if (!Array.isArray(days) || !days.length) {
        return '';
    }
    return days.map(function (day) { return DAY_CODES[day] || day.slice(0, 3); }).join('');
}

export function formatSectionSchedule(sec) {
    if (!sec) {
        return '';
    }
    return getSectionMeetings(sec).map(formatMeetingLine).join('; ');
}
