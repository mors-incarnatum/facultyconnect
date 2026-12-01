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
    // Cursors written by the current migration stop before blockers. Older
    // versions advanced past skipped rows, so their cursors must be replayed
    // from the beginning once before this marker is trusted.
    cursorVersion: {
        type: Number,
        min: 1
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
}, { versionKey: false });

module.exports = mongoose.model('CredentialMigrationState', CredentialMigrationStateSchema);
