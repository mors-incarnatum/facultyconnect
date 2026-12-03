// import module `mongoose`
var mongoose = require('mongoose');

// import shared enums, regexes, and time range validator from ./schemaConstants.js
var constants = require('./schemaConstants.js');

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

function isCanonicalMeetingPair(meetings) {
    if (!Array.isArray(meetings) || meetings.length !== 2) {
        return false;
    }
    var first = meetings[0];
    var second = meetings[1];
    if (!first || !second) {
        return false;
    }
    var daySet = new Set([first.day, second.day]);
    var validDays = daySet.size === 2 && (
        (daySet.has('Monday') && daySet.has('Thursday')) ||
        (daySet.has('Tuesday') && daySet.has('Friday'))
    );
    if (!validDays) {
        return false;
    }
    if (first.start !== second.start || first.end !== second.end) {
        return false;
    }
    if (!constants.isValidTimeRange(first.start, first.end) || !isCanonicalInterval(first.start, first.end)) {
        return false;
    }
    if (!first.mode || first.mode !== second.mode || (first.mode !== 'in-person' && first.mode !== 'online')) {
        return false;
    }
    if (!first.campus || first.campus !== second.campus || (first.campus !== 'Manila' && first.campus !== 'Laguna')) {
        return false;
    }
    var firstRoom = typeof first.room === 'string' ? first.room.trim() : '';
    var secondRoom = typeof second.room === 'string' ? second.room.trim() : '';
    return Boolean(firstRoom) && firstRoom === secondRoom;
}

// Store room and delivery mode per meeting because one section can use different locations by day.
var CourseMeetingSchema = new mongoose.Schema({
    day: { type: String, required: true, enum: constants.DAYS },
    start: { type: String, required: true, match: constants.TIME_REGEX },
    end: { type: String, required: true, match: constants.TIME_REGEX },
    mode: { type: String, required: true, enum: ['in-person', 'online'] },
    campus: { type: String, required: true, enum: constants.OPTIONAL_CAMPUSES },
    room: { type: String, required: true, trim: true }
}, { _id: false });

// defines the schema for collection `coursesections`
var CourseSectionSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    term: {
        type: String,
        required: true,
        trim: true
    },
    courseCode: {
        type: String,
        required: true,
        uppercase: true,
        trim: true
    },
    courseName: {
        type: String,
        required: true,
        trim: true
    },
    section: {
        type: String,
        required: true,
        uppercase: true,
        trim: true
    },
    facultyId: {
        type: String,
        default: ''
    },
    meetings: {
        type: [CourseMeetingSchema],
        required: true,
        validate: {
            validator: isCanonicalMeetingPair,
            message: 'A course section must define a canonical 2-day MH or TF meeting pair.'
        }
    }
});

// prevent duplicate course + section offerings within the same term
CourseSectionSchema.index({ term: 1, courseCode: 1, section: 1 }, { unique: true });

// support faculty teaching-load lookups per term
CourseSectionSchema.index({ facultyId: 1, term: 1 });

/*
    exports a mongoose.model object based on `CourseSectionSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `coursesections` -> plural of the argument `CourseSection`
*/
module.exports = mongoose.model('CourseSection', CourseSectionSchema);
