// import module `mongoose`
var mongoose = require('mongoose');

// import shared enums, regexes, and range validators from ./constants.js
var constants = require('./constants.js');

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
    },
    // Durable intent for a publication interrupted between slot and schedule writes.
    // This is cleared only after both sides have been reconciled successfully.
    publication: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    }
});

// enforce unique weekdays, valid non-overlapping intervals, and valid exception ranges
// preserves saved intervals on disabled rows so toggling a day back on restores its hours
ScheduleSchema.pre('validate', function () {
    var seenDays = new Set();
    var weekly = Array.isArray(this.weekly) ? this.weekly : [];

    for (var r = 0; r < weekly.length; r++) {
        var row = weekly[r];
        if (!row) {
            continue;
        }

        if (seenDays.has(row.day)) {
            this.invalidate('weekly.' + r + '.day', 'Duplicate weekly row for ' + row.day + '.');
        }
        seenDays.add(row.day);

        var intervals = Array.isArray(row.intervals) ? row.intervals : [];
        for (var i = 0; i < intervals.length; i++) {
            var interval = intervals[i];
            if (interval && interval.start && interval.end && !constants.isValidTimeRange(interval.start, interval.end)) {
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

    var exceptions = Array.isArray(this.exceptions) ? this.exceptions : [];
    for (var e = 0; e < exceptions.length; e++) {
        var range = exceptions[e];
        if (range && range.start && range.end && !constants.isValidDateRange(range.start, range.end)) {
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
