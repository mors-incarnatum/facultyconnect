// shared enums and query projections for Mongoose models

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
var APPOINTMENT_STATUSES = [
    'pending',
    'confirmed',
    'completed',
    'declined',
    'cancelled'
];

// query projections for list/workspace summaries vs. full profile detail views
var USER_SUMMARY_PROJECTION = '-pw -__v -bio -education -consultationStyle';
var FACULTY_DETAIL_PROJECTION = '-pw -__v';
var STUDENT_SUMMARY_PROJECTION = 'id role name email pronouns avatar program yearLevel';

module.exports = {
    DAYS: DAYS,
    CAMPUSES: CAMPUSES,
    OPTIONAL_CAMPUSES: OPTIONAL_CAMPUSES,
    SLOT_MODES: SLOT_MODES,
    SLOT_SOURCES: SLOT_SOURCES,
    APPOINTMENT_STATUSES: APPOINTMENT_STATUSES,
    USER_SUMMARY_PROJECTION: USER_SUMMARY_PROJECTION,
    FACULTY_DETAIL_PROJECTION: FACULTY_DETAIL_PROJECTION,
    STUDENT_SUMMARY_PROJECTION: STUDENT_SUMMARY_PROJECTION
};
