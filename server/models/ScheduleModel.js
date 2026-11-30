// import module `mongoose`
var mongoose = require('mongoose');

// import shared schedule enums and validators
var constants = require('./constants.js');
var validationRules = require('../validators/validationRules.js');
var scheduleValidators = require('../validators/scheduleValidators.js');

// defines the sub-schema for an individual consultation interval within a day
var IntervalSchema = new mongoose.Schema({
    start: {
        type: String,
        required: true,
        match: validationRules.TIME_REGEX
    },
    end: {
        type: String,
        required: true,
        match: validationRules.TIME_REGEX
    },
    location: {
        type: String,
        default: '',
        trim: true
    },
    campus: {
        type: String,
        enum: constants.OPTIONAL_CAMPUSES,
        default: ''
    }
}, { _id: false });

// defines the sub-schema for each weekly recurring availability row
var WeeklyRowSchema = new mongoose.Schema({
    day: {
        type: String,
        required: true,
        enum: constants.DAYS
    },
    enabled: {
        type: Boolean,
        required: true,
        default: false
    },
    intervals: {
        type: [IntervalSchema],
        default: []
    }
}, { _id: false });

// defines the sub-schema for date-range exceptions (holidays or blocked periods)
var ExceptionRangeSchema = new mongoose.Schema({
    start: {
        type: String,
        required: true,
        match: validationRules.DATE_REGEX
    },
    end: {
        type: String,
        required: true,
        match: validationRules.DATE_REGEX
    }
}, { _id: false });

// defines the schema for collection `schedules`
var ScheduleSchema = new mongoose.Schema({
    facultyId: {
        type: String,
        required: true,
        unique: true
    },
    weekly: {
        type: [WeeklyRowSchema],
        required: true
    },
    exceptions: {
        type: [ExceptionRangeSchema],
        default: []
    },
    location: {
        type: String,
        default: '',
        trim: true
    },
    campus: {
        type: String,
        enum: constants.OPTIONAL_CAMPUSES,
        default: 'Manila'
    },
    weeks: {
        type: Number,
        default: 4,
        min: 1,
        max: 16
    },
    // Durable intent for a publication interrupted between slot and schedule writes.
    // This is cleared only after both sides have been reconciled successfully.
    publication: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    }
});

scheduleValidators.attach(ScheduleSchema);

/*
    exports a mongoose.model object based on `ScheduleSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `schedules` -> plural of the argument `Schedule`
*/
module.exports = mongoose.model('Schedule', ScheduleSchema);
