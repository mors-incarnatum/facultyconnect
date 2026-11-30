// import module `mongoose`
var mongoose = require('mongoose');

// import shared slot enums from ./constants.js
var constants = require('./constants.js');
var validationRules = require('../validators/validationRules.js');
var slotValidators = require('../validators/slotValidators.js');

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
        match: validationRules.DATE_REGEX
    },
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

slotValidators.attach(SlotSchema);

// prevent duplicate consultation slots for the same faculty member and time range
SlotSchema.index({ facultyId: 1, date: 1, start: 1, end: 1 }, { unique: true });

// support faculty availability and workspace lookups ordered by date
SlotSchema.index({ facultyId: 1, date: 1 });

/*
    exports a mongoose.model object based on `SlotSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `slots` -> plural of the argument `Slot`
*/
module.exports = mongoose.model('Slot', SlotSchema);
