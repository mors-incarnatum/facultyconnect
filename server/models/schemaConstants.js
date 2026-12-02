// shared enums, validation patterns, and range helpers for Mongoose schemas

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
    isValidTimeRange: isValidTimeRange,
    isValidDateRange: isValidDateRange
};
