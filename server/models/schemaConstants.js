// shared enums, validation patterns, and helpers for Mongoose schemas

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

var CANONICAL_INTERVALS = [
    ['07:30', '09:00'],
    ['09:15', '10:45'],
    ['11:00', '12:30'],
    ['12:45', '14:15'],
    ['14:30', '16:00'],
    ['16:15', '17:45'],
    ['18:00', '19:30'],
    ['19:45', '21:15']
];

function isCanonicalInterval(start, end) {
    return CANONICAL_INTERVALS.some(function (pair) {
        return pair[0] === start && pair[1] === end;
    });
}

function hasCanonicalDays(firstDay, secondDay) {
    var daySet = new Set([firstDay, secondDay]);
    if (daySet.size !== 2) {
        return false;
    }
    if (daySet.has('Monday') && daySet.has('Thursday')) {
        return true;
    }
    return daySet.has('Tuesday') && daySet.has('Friday');
}

function hasMatchingCanonicalTime(first, second) {
    if (first.start !== second.start || first.end !== second.end) {
        return false;
    }
    if (!isValidTimeRange(first.start, first.end)) {
        return false;
    }
    return isCanonicalInterval(first.start, first.end);
}

function hasMatchingDeliveryDetails(first, second) {
    if (first.mode !== second.mode || !SLOT_MODES.includes(first.mode)) {
        return false;
    }
    if (first.campus !== second.campus) {
        return false;
    }
    return CAMPUSES.includes(first.campus);
}

function hasMatchingRoom(firstRoom, secondRoom) {
    var normalizedFirstRoom = '';
    if (typeof firstRoom === 'string') {
        normalizedFirstRoom = firstRoom.trim();
    }
    var normalizedSecondRoom = '';
    if (typeof secondRoom === 'string') {
        normalizedSecondRoom = secondRoom.trim();
    }
    return Boolean(normalizedFirstRoom) && normalizedFirstRoom === normalizedSecondRoom;
}

function isCanonicalMeetingPair(meetings) {
    if (!Array.isArray(meetings) || meetings.length !== 2) {
        return false;
    }

    var first = meetings[0];
    var second = meetings[1];
    if (!first || !second) {
        return false;
    }

    if (!hasCanonicalDays(first.day, second.day)) {
        return false;
    }
    if (!hasMatchingCanonicalTime(first, second)) {
        return false;
    }
    if (!hasMatchingDeliveryDetails(first, second)) {
        return false;
    }
    return hasMatchingRoom(first.room, second.room);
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
    isValidDateRange: isValidDateRange,
    isCanonicalMeetingPair: isCanonicalMeetingPair
};
