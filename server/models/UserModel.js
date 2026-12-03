// import module `mongoose`
var mongoose = require('mongoose');

// defines the schema for collection `users`
var UserSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    passwordHash: {
        type: String,
        required: true,
        select: false
    },
    pronouns: {
        type: String,
        default: '',
        trim: true
    },
    avatar: {
        type: String,
        default: '',
        trim: true
    },
    // Selected only by the profile-photo endpoint; never included in user payloads.
    photoData: {
        type: Buffer,
        select: false
    },
    photoId: {
        type: String,
        select: false,
        index: { unique: true, sparse: true }
    }
}, { discriminatorKey: 'role' });

/*
    exports a mongoose.model object based on `UserSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `users` -> plural of the argument `User`
*/
module.exports = mongoose.model('User', UserSchema);
