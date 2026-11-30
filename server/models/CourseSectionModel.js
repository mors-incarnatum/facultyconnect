// import module `mongoose`
var mongoose = require('mongoose');

// import shared enums, regexes, and time range validator from ./constants.js
var constants = require('./constants.js');

// Store room and delivery mode per meeting because one section can use different locations by day.
var CourseMeetingSchema = new mongoose.Schema({
    day: { type: String, required: true, enum: constants.DAYS },
    start: { type: String, required: true, match: constants.TIME_REGEX },
    end: { type: String, required: true, match: constants.TIME_REGEX },
    mode: { type: String, enum: ['in-person', 'online'], default: 'in-person' },
    campus: { type: String, enum: constants.OPTIONAL_CAMPUSES, default: 'Manila' },
    room: { type: String, default: '', trim: true }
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
        required: true
    },
    days: {
        type: [String],
        required: true,
        enum: constants.DAYS,
        validate: {
            validator: function (arr) {
                return Array.isArray(arr) && arr.length > 0 && new Set(arr).size === arr.length;
            },
            message: 'A course section must list at least one unique meeting day.'
        }
    },
    start: {
        type: String,
        required: true,
        match: constants.TIME_REGEX
    },
    end: {
        type: String,
        required: true,
        match: constants.TIME_REGEX
    },
    campus: {
        type: String,
        enum: constants.OPTIONAL_CAMPUSES,
        default: 'Manila'
    },
    room: {
        type: String,
        default: '',
        trim: true
    },
    meetings: {
        type: [CourseMeetingSchema],
        default: undefined,
        validate: {
            validator: function (meetings) {
                return !Array.isArray(meetings) || meetings.every(function (meeting) {
                    return constants.isValidTimeRange(meeting.start, meeting.end);
                });
            },
            message: 'Each course meeting must end after it starts.'
        }
    }
});

// enforce valid start < end meeting window on document validation
CourseSectionSchema.pre('validate', function () {
    if (this.start && this.end && !constants.isValidTimeRange(this.start, this.end)) {
        this.invalidate('end', 'Course section end time must be after start time.');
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
