const mongoose = require('mongoose');

const RateLimitSchema = new mongoose.Schema({
    keyHash: {
        type: String,
        required: true,
        match: /^[a-f0-9]{64}$/,
        unique: true,
        select: false
    },
    windowStartedAt: {
        type: Date,
        required: true
    },
    count: {
        type: Number,
        required: true,
        min: 1
    },
    expiresAt: {
        type: Date,
        required: true
    }
}, {
    collection: 'rate_limits',
    versionKey: false
});

RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('RateLimit', RateLimitSchema);
