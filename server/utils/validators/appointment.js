const schemaConstants = require('../../models/schemaConstants.js');
const appointmentPolicy = require('../../../shared/appointmentPolicy.mjs');
const primitives = require('./primitives.js');

const STATUSES = schemaConstants.APPOINTMENT_STATUSES;
const TERM_PATTERN = /^Term [1-3], AY \d{4}[–-]\d{4}$/;

function isValidOptionalDescription(value) {
    if (value == null) {
        return true;
    }
    return typeof value === 'string' && value.length <= 1000;
}

function validateCourseSpecificFields(body, fields) {
    if (!primitives.isValidId(body.courseSectionId)) {
        fields.courseSectionId = 'Choose one of your enrolled courses.';
    }
}

function validateGeneralFields(body, fields) {
    const hasSectionId = body.courseSectionId !== undefined && body.courseSectionId !== '';
    if (hasSectionId) {
        fields.courseSectionId = 'General consultations cannot include a course section.';
    }
    if (!primitives.isTrimmedLengthBetween(body.subject, 1, 120)) {
        fields.subject = 'Enter a subject or course.';
    }
}

function fieldsOrNull(fields) {
    if (Object.keys(fields).length) {
        return fields;
    }
    return null;
}

function appointmentCreateCheck(body) {
    const fields = {};
    if (!primitives.isValidId(body.slotId)) {
        fields.slotId = 'Select a valid consultation slot.';
    }
    if (!['course-specific', 'general'].includes(body.consultationType)) {
        fields.consultationType = 'Choose a valid consultation type.';
    } else if (body.consultationType === 'course-specific') {
        validateCourseSpecificFields(body, fields);
    } else {
        validateGeneralFields(body, fields);
    }
    if (!primitives.isTrimmedLengthBetween(body.topic, 1, 160)) {
        fields.topic = 'Enter a topic between 1 and 160 characters.';
    }
    if (!isValidOptionalDescription(body.description)) {
        fields.description = 'Preparation notes must be no more than 1000 characters.';
    }
    return fieldsOrNull(fields);
}

function statusCheck(body) {
    if (appointmentPolicy.FACULTY_TRANSITION_TARGETS.includes(body.status)) {
        return null;
    }
    return { status: 'Choose a valid consultation status.' };
}

function statusQueryCheck(query) {
    if (!query.status || STATUSES.includes(query.status)) {
        return null;
    }
    return { status: 'Choose a valid consultation status.' };
}

function termQueryCheck(query) {
    if (!query.term || TERM_PATTERN.test(query.term)) {
        return null;
    }
    return { term: 'Choose a valid academic term.' };
}

function slotIdQueryCheck(query) {
    if (primitives.isValidId(query.slotId)) {
        return null;
    }
    return { slotId: 'Select a valid consultation slot.' };
}

function topicUpdateCheck(body) {
    const fields = {};
    const hasSubject = body.subject !== undefined;
    if (hasSubject && !primitives.isTrimmedLengthBetween(body.subject, 1, 120)) {
        fields.subject = 'Enter a subject or course.';
    }
    if (!primitives.isTrimmedLengthBetween(body.topic, 1, 160)) {
        fields.topic = 'Enter a topic no longer than 160 characters.';
    }
    return fieldsOrNull(fields);
}

module.exports = {
    appointmentCreateCheck: appointmentCreateCheck,
    statusCheck: statusCheck,
    statusQueryCheck: statusQueryCheck,
    termQueryCheck: termQueryCheck,
    slotIdQueryCheck: slotIdQueryCheck,
    topicUpdateCheck: topicUpdateCheck
};
