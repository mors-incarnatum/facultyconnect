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
    // Kept hidden only so the scoped migration can read and remove legacy credentials.
    pw: {
        type: String,
        select: false
    },
    isSeedAccount: {
        type: Boolean,
        default: false,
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
    }
}, { discriminatorKey: 'role' });

/*
    exports a mongoose.model object based on `UserSchema` (defined above)
    when another script exports from this file
    This model executes CRUD operations
    to collection `users` -> plural of the argument `User`
*/
module.exports = mongoose.model('User', UserSchema);
