const mongoose = require('mongoose');

const CredentialMigrationStateSchema = new mongoose.Schema({
    id: {
        type: String,
        required: true,
        unique: true
    },
    lastProcessedId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
}, { versionKey: false });

module.exports = mongoose.model('CredentialMigrationState', CredentialMigrationStateSchema);
