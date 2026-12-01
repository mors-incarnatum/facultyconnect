// shared enums, validation patterns, query projections, and range helpers for Mongoose models

var DAYS = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday'
];

var CAMPUSES = ['Manila', 'Laguna'];
var OPTIONAL_CAMPUSES = ['Manila', 'Laguna', ''];
var SLOT_MODES = ['in-person', 'online'];
var SLOT_SOURCES = ['manual', 'weekly'];
var appointmentPolicy = require('../../shared/appointmentPolicy.mjs');
var APPOINTMENT_STATUSES = appointmentPolicy.STATUSES.slice();

// validation patterns for ISO date (YYYY-MM-DD) and 24-hour time (HH:MM)
var DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
var TIME_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
var EMAIL_PATTERN = /^(?=.{3,254}$)(?!.*[\x00-\x20\x7f])(?:[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*)@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
var ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
var SCHEDULE_WEEKS = [1, 2, 3, 4, 6, 8, 12, 16];

// query projections for list/workspace summaries vs. full profile detail views
var USER_SUMMARY_PROJECTION = 'id role name email pronouns avatar rank department campus motto specialties office bio education consultationStyle consultationTip program yearLevel enrolledTerm enrolledSectionIds -_id';
var FACULTY_DETAIL_PROJECTION = 'id role name pronouns avatar rank department campus motto specialties office bio education consultationStyle consultationTip -_id';
var STUDENT_SUMMARY_PROJECTION = 'id role name pronouns avatar program yearLevel -_id';
var PUBLIC_FACULTY_PROJECTION = 'id role name pronouns avatar rank department campus motto specialties -_id';

// zero-padded 24-hour HH:MM and YYYY-MM-DD strings compare accurately lexicographically
function isValidTimeRange(start, end) {
    return Boolean(start && end && start < end);
}

function isValidDateRange(start, end) {
    return Boolean(start && end && start <= end);
}

module.exports = {
    DAYS: DAYS,
    CAMPUSES: CAMPUSES,
    OPTIONAL_CAMPUSES: OPTIONAL_CAMPUSES,
    SLOT_MODES: SLOT_MODES,
    SLOT_SOURCES: SLOT_SOURCES,
    APPOINTMENT_STATUSES: APPOINTMENT_STATUSES,
    DATE_REGEX: DATE_REGEX,
    TIME_REGEX: TIME_REGEX,
    EMAIL_PATTERN: EMAIL_PATTERN,
    ID_PATTERN: ID_PATTERN,
    SCHEDULE_WEEKS: SCHEDULE_WEEKS,
    USER_SUMMARY_PROJECTION: USER_SUMMARY_PROJECTION,
    FACULTY_DETAIL_PROJECTION: FACULTY_DETAIL_PROJECTION,
    STUDENT_SUMMARY_PROJECTION: STUDENT_SUMMARY_PROJECTION,
    PUBLIC_FACULTY_PROJECTION: PUBLIC_FACULTY_PROJECTION,
    isValidTimeRange: isValidTimeRange,
    isValidDateRange: isValidDateRange
};
