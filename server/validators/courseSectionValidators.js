var validationRules = require('./validationRules.js');

function attach(CourseSectionSchema) {
    CourseSectionSchema.path('days').validate(function (arr) {
        return Array.isArray(arr) && arr.length > 0 && new Set(arr).size === arr.length;
    }, 'A course section must list at least one unique meeting day.');

    CourseSectionSchema.path('meetings').validate(function (meetings) {
        return !Array.isArray(meetings) || meetings.every(function (meeting) {
            return validationRules.isValidTimeRange(meeting.start, meeting.end);
        });
    }, 'Each course meeting must end after it starts.');

    CourseSectionSchema.pre('validate', function () {
        if (this.start && this.end && !validationRules.isValidTimeRange(this.start, this.end)) {
            this.invalidate('end', 'Course section end time must be after start time.');
        }
    });
}

module.exports = { attach: attach };
