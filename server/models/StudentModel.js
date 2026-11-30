// import module `mongoose`
var mongoose = require('mongoose');

// import base model `User` from ./UserModel.js
var User = require('./UserModel.js');

// defines the discriminator schema for student users in collection `users`
var StudentSchema = new mongoose.Schema({
    program: {
        type: String,
        default: 'Undeclared',
        trim: true
    },
    yearLevel: {
        type: String,
        default: '',
        trim: true
    },
    enrolledTerm: {
        type: String,
        default: 'Term 1, AY 2026–2027',
        trim: true
    },
    enrolledSectionIds: {
        type: [String],
        default: []
    },
    // Durable per-student marker for the one-time seeded enrollment migration.
    // It is intentionally absent on legacy documents until the compare-and-set runs.
    seedEnrollmentMigrationVersion: {
        type: String,
        default: undefined,
        select: false
    }
});

// index enrolled section IDs for section roster and eligibility lookups
StudentSchema.index({ enrolledSectionIds: 1 });

/*
    exports a discriminator model `Student` registered on `User`
    with role discriminator value `'student'`
*/
module.exports = User.discriminator('Student', StudentSchema, 'student');
