var constants = require('../models/constants.js');
var validationRules = require('./validationRules.js');

function attach(SlotSchema) {
    SlotSchema.pre('validate', function () {
        if (this.start && this.end && !validationRules.isValidTimeRange(this.start, this.end)) {
            this.invalidate('end', 'Slot end time must be after start time.');
        }

        if (this.mode === 'online') {
            this.campus = '';
        } else if (this.mode === 'in-person' && constants.CAMPUSES.indexOf(this.campus) === -1) {
            this.invalidate('campus', 'A valid campus is required for in-person slots.');
        }
    });
}

module.exports = { attach: attach };
