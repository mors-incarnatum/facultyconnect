// import module `mongoose`
var mongoose = require('mongoose');

// import shared appointment statuses from ./schemaConstants.js
var constants = require('./schemaConstants.js');
var appointmentPolicy = require('../../shared/appointmentPolicy.mjs');

// defines the schema for collection `appointments`
var AppointmentSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    studentId: {
        type: String,
        required: true
    },
    slotId: {
        type: String,
        required: true
    },
    consultationType: {
        type: String,
        enum: ['course-specific', 'general'],
        default: undefined
    },
    courseSectionId: {
        type: String,
        default: undefined,
        trim: true
    },
    status: {
        type: String,
        required: true,
        enum: constants.APPOINTMENT_STATUSES,
        default: appointmentPolicy.PENDING
    },
    subject: {
        type: String,
        required: true,
        trim: true
    },
    topic: {
        type: String,
        default: null,
        trim: true
    },
    description: {
        type: String,
        default: null,
        trim: true
    },
    autoDeclined: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

// prevent contradictory status combinations where autoDeclined is true without declined status
AppointmentSchema.pre('validate', function () {
    if (this.autoDeclined && this.status !== appointmentPolicy.DECLINED) {
        this.invalidate('autoDeclined', 'Only declined appointments can be marked autoDeclined.');
    }
});

// allow at most one active booking per consultation slot
AppointmentSchema.index(
    { slotId: 1 },
    { unique: true, partialFilterExpression: { status: { $in: appointmentPolicy.ACTIVE.slice() } } }
);

// index studentId for student appointment queries
AppointmentSchema.index({ studentId: 1 });

// index pending/status sweeps by status and slotId
AppointmentSchema.index({ status: 1, slotId: 1 });

/*
    exports a mongoose.model object based on `AppointmentSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `appointments` -> plural of the argument `Appointment`
*/
module.exports = mongoose.model('Appointment', AppointmentSchema);
