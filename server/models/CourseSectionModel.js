// import module `mongoose`
var mongoose = require('mongoose');

// import shared enums, regexes, and time range validator from ./schemaConstants.js
var constants = require('./schemaConstants.js');

// Store room and delivery mode per meeting because one section can use different locations by day.
var CourseMeetingSchema = new mongoose.Schema({
    day: {
        type: String,
        required: true,
        enum: constants.DAYS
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
    mode: {
        type: String,
        required: true,
        enum: constants.SLOT_MODES
    },
    campus: {
        type: String,
        required: true,
        enum: constants.OPTIONAL_CAMPUSES
    },
    room: {
        type: String,
        required: true,
        trim: true
    }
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
            validator: constants.isCanonicalMeetingPair,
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
