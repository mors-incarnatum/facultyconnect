// import module `mongoose`
var mongoose = require('mongoose');

// import base model `User` from ./UserModel.js
var User = require('./UserModel.js');

// import shared campus options from ./schemaConstants.js
var constants = require('./schemaConstants.js');

// defines the discriminator schema for faculty users in collection `users`
var FacultySchema = new mongoose.Schema({
    department: {
        type: String,
        required: true,
        trim: true
    },
    rank: {
        type: String,
        default: 'Faculty',
        trim: true
    },
    office: {
        type: String,
        default: 'To be announced',
        trim: true
    },
    campus: {
        type: String,
        enum: constants.OPTIONAL_CAMPUSES,
        default: 'Manila'
    },
    motto: {
        type: String,
        default: '',
        trim: true
    },
    bio: {
        type: String,
        default: '',
        trim: true
    },
    specialties: {
        type: [String],
        default: []
    },
    education: {
        type: String,
        default: '',
        trim: true
    },
    consultationStyle: {
        type: String,
        default: '',
        trim: true
    },
    consultationTip: {
        type: String,
        default: '',
        trim: true
    },
    offersGeneralConsultations: {
        type: Boolean,
        default: false
    }
});

// index faculty lookups filtered by department and campus
FacultySchema.index({ department: 1, campus: 1 });

/*
    exports a discriminator model `Faculty` registered on `User`
    with role discriminator value `'faculty'`
*/
module.exports = User.discriminator('Faculty', FacultySchema, 'faculty');
