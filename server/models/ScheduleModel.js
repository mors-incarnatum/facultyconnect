// import module `mongoose`
var mongoose = require('mongoose');

// import shared enums, regexes, and range validators from ./schemaConstants.js
var constants = require('./schemaConstants.js');

function hasInvalidIntervalTimes(interval) {
    if (!interval) {
        return false;
    }
    if (!interval.start || !interval.end) {
        return false;
    }
    return !constants.isValidTimeRange(interval.start, interval.end);
}

function hasInvalidExceptionDates(range) {
    if (!range) {
        return false;
    }
    if (!range.start || !range.end) {
        return false;
    }
    return !constants.isValidDateRange(range.start, range.end);
}

// defines the sub-schema for an individual consultation interval within a day
var IntervalSchema = new mongoose.Schema({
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
        match: constants.DATE_REGEX
    },
    end: {
        type: String,
        required: true,
        match: constants.DATE_REGEX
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
    }
});

// enforce unique weekdays, valid non-overlapping intervals, and valid exception ranges
// preserves saved intervals on disabled rows so toggling a day back on restores its hours
ScheduleSchema.pre('validate', function () {
    var seenDays = new Set();
    var weekly = [];
    if (Array.isArray(this.weekly)) {
        weekly = this.weekly;
    }

    for (var r = 0; r < weekly.length; r++) {
        var row = weekly[r];
        if (!row) {
            continue;
        }

        if (seenDays.has(row.day)) {
            this.invalidate('weekly.' + r + '.day', 'Duplicate weekly row for ' + row.day + '.');
        }
        seenDays.add(row.day);

        var intervals = [];
        if (Array.isArray(row.intervals)) {
            intervals = row.intervals;
        }
        for (var i = 0; i < intervals.length; i++) {
            var interval = intervals[i];
            if (hasInvalidIntervalTimes(interval)) {
                this.invalidate(
                    'weekly.' + r + '.intervals.' + i + '.end',
                    'Interval end time must be after start time.'
                );
            }
        }

        if (!row.enabled) {
            continue;
        }

        if (intervals.length === 0) {
            this.invalidate('weekly.' + r + '.intervals', row.day + ' must include at least one interval when enabled.');
            continue;
        }

        var sorted = intervals.slice().sort(function (a, b) {
            return String(a.start || '').localeCompare(String(b.start || ''));
        });
        for (var j = 1; j < sorted.length; j++) {
            if (sorted[j].start < sorted[j - 1].end) {
                this.invalidate(
                    'weekly.' + r + '.intervals',
                    'Overlapping intervals on ' + row.day + '.'
                );
                break;
            }
        }
    }

    var exceptions = [];
    if (Array.isArray(this.exceptions)) {
        exceptions = this.exceptions;
    }
    for (var e = 0; e < exceptions.length; e++) {
        var range = exceptions[e];
        if (hasInvalidExceptionDates(range)) {
            this.invalidate('exceptions.' + e + '.end', 'Exception end date must be on or after start date.');
        }
    }
});

/*
    exports a mongoose.model object based on `ScheduleSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `schedules` -> plural of the argument `Schedule`
*/
module.exports = mongoose.model('Schedule', ScheduleSchema);
