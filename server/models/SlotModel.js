// import module `mongoose`
var mongoose = require('mongoose');

// import shared enums, regexes, and time range validator from ./schemaConstants.js
var constants = require('./schemaConstants.js');

// defines the schema for collection `slots`
var SlotSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    facultyId: {
        type: String,
        required: true
    },
    date: {
        type: String,
        required: true,
        match: constants.DATE_REGEX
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
        enum: constants.SLOT_MODES,
        default: 'in-person'
    },
    location: {
        type: String,
        required: true,
        trim: true
    },
    campus: {
        type: String,
        enum: constants.OPTIONAL_CAMPUSES,
        default: ''
    },
    source: {
        type: String,
        enum: constants.SLOT_SOURCES,
        default: 'manual'
    }
});

function hasInvalidSlotTimes(slot) {
    if (!slot.start || !slot.end) {
        return false;
    }
    return !constants.isValidTimeRange(slot.start, slot.end);
}

// enforce valid time range and mode-specific campus rules on document validation
SlotSchema.pre('validate', function () {
    if (hasInvalidSlotTimes(this)) {
        this.invalidate('end', 'Slot end time must be after start time.');
    }

    if (this.mode === 'online') {
        this.campus = '';
    } else if (this.mode === 'in-person' && constants.CAMPUSES.indexOf(this.campus) === -1) {
        this.invalidate('campus', 'A valid campus is required for in-person slots.');
    }
});

// prevent duplicate consultation slots for the same faculty member and time range
SlotSchema.index({ facultyId: 1, date: 1, start: 1, end: 1 }, { unique: true });

/*
    exports a mongoose.model object based on `SlotSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `slots` -> plural of the argument `Slot`
*/
module.exports = mongoose.model('Slot', SlotSchema);
