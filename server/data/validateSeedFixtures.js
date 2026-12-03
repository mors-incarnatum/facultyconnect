const { ACTIVE } = require('../../shared/appointmentPolicy.mjs');
const { businessSlotTime } = require('../../shared/businessTime.mjs');
const { CURRENT_TERM } = require('../../shared/classSchedulePolicy.mjs');
const { hasCompleteScheduleWeek } = require('../../shared/schedulePolicy.mjs');
const { findClassScheduleConflict } = require('../utils/enrollment.js');

function requireFixture(condition, code) {
    if (!condition) {
        const err = new Error();
        err.code = code;
        throw err;
    }
}

function indexRecords(records, expectedCount, key = 'id') {
    requireFixture(Array.isArray(records) && records.length === expectedCount, 'INVALID_SEED_RECORD_COUNT');
    const items = new Map(records.map(function (record) { return [record[key], record]; }));
    requireFixture(items.size === records.length && !items.has(undefined), 'INVALID_SEED_RECORD_IDS');
    return items;
}

function slotsOverlap(a, b) {
    if (a.date !== b.date) {
        return false;
    }
    if (a.start >= b.end) {
        return false;
    }
    return b.start < a.end;
}

function isValidExceptionRange(range) {
    if (!Number.isFinite(businessSlotTime(range.start, '00:00'))) {
        return false;
    }
    if (!Number.isFinite(businessSlotTime(range.end, '00:00'))) {
        return false;
    }
    return range.start <= range.end;
}

function validateSeedFixtures(fixtures) {
    const faculty = indexRecords(fixtures.initialFaculty, 13);
    const students = indexRecords(fixtures.initialStudents, 14);
    const sections = indexRecords(fixtures.initialCourseSections, 58);
    const slots = indexRecords(fixtures.initialSlots, 42);
    const appointments = indexRecords(fixtures.initialAppointments, 21);
    const schedules = indexRecords(fixtures.initialSchedules, 13, 'facultyId');

    for (const section of sections.values()) {
        requireFixture(faculty.has(section.facultyId) && section.term === CURRENT_TERM, 'INVALID_SEED_SECTION_FACULTY_OR_TERM');
    }
    for (const student of students.values()) {
        const sectionIds = student.enrolledSectionIds;
        requireFixture(student.enrolledTerm === CURRENT_TERM && Array.isArray(sectionIds)
            && new Set(sectionIds).size === sectionIds.length
            && sectionIds.every(function (id) { return sections.has(id); }), 'INVALID_SEED_ROSTER');
    }
    for (const schedule of schedules.values()) {
        requireFixture(faculty.has(schedule.facultyId) && hasCompleteScheduleWeek(schedule.weekly), 'INVALID_SEED_SCHEDULE');
        requireFixture(Array.isArray(schedule.exceptions) && schedule.exceptions.every(isValidExceptionRange), 'INVALID_SEED_SCHEDULE_DATES');
    }

    const slotsByFaculty = new Map();
    for (const slot of slots.values()) {
        const start = businessSlotTime(slot.date, slot.start);
        const end = businessSlotTime(slot.date, slot.end);
        requireFixture(faculty.has(slot.facultyId) && Number.isFinite(start) && end > start, 'INVALID_SEED_SLOT');
        const otherSlots = slotsByFaculty.get(slot.facultyId) || [];
        requireFixture(!otherSlots.some(function (other) { return slotsOverlap(slot, other); }), 'CONFLICTING_SEED_SLOTS');
        otherSlots.push(slot);
        slotsByFaculty.set(slot.facultyId, otherSlots);
        const teaching = fixtures.initialCourseSections.filter(function (section) { return section.facultyId === slot.facultyId; });
        requireFixture(!findClassScheduleConflict(slot, teaching), 'CONFLICTING_SEED_FACULTY_CLASS');
    }

    const takenSlots = new Set();
    const activeSlotsByStudent = new Map();
    const generalIds = new Set();
    for (const appointment of appointments.values()) {
        const student = students.get(appointment.studentId);
        const slot = slots.get(appointment.slotId);
        requireFixture(student && slot, 'INVALID_SEED_APPOINTMENT_REFERENCE');
        const enrolled = student.enrolledSectionIds.map(function (id) { return sections.get(id); });
        if (appointment.consultationType === 'general') {
            requireFixture(faculty.get(slot.facultyId).offersGeneralConsultations === true
                && !Object.hasOwn(appointment, 'courseSectionId') && typeof appointment.subject === 'string'
                && Boolean(appointment.subject.trim()), 'INVALID_SEED_GENERAL_APPOINTMENT');
            generalIds.add(appointment.id);
        } else {
            const section = sections.get(appointment.courseSectionId);
            requireFixture(appointment.consultationType === 'course-specific' && section
                && student.enrolledSectionIds.includes(section.id) && section.facultyId === slot.facultyId
                && appointment.subject === section.courseCode, 'INVALID_SEED_COURSE_APPOINTMENT');
        }
        requireFixture(!findClassScheduleConflict(slot, enrolled), 'CONFLICTING_SEED_STUDENT_CLASS');
        if (!ACTIVE.includes(appointment.status)) {
            continue;
        }

        const otherSlots = activeSlotsByStudent.get(student.id) || [];
        requireFixture(!takenSlots.has(slot.id) && !otherSlots.some(function (other) { return slotsOverlap(slot, other); }),
            'CONFLICTING_SEED_APPOINTMENTS');
        takenSlots.add(slot.id);
        otherSlots.push(slot);
        activeSlotsByStudent.set(student.id, otherSlots);
    }

    const expectedGeneral = ['a2', 'a8', 'a10', 'a13', 'a14', 'a17', 'a21'];
    requireFixture(generalIds.size === expectedGeneral.length && expectedGeneral.every(function (id) {
        return generalIds.has(id);
    }), 'INVALID_SEED_GENERAL_APPOINTMENT_IDS');
    const optIns = [...faculty.values()].filter(function (row) { return row.offersGeneralConsultations === true; });
    requireFixture(optIns.length === 4 && ['f1', 'f2', 'f3', 'f5'].every(function (id) {
        return faculty.get(id)?.offersGeneralConsultations === true;
    }), 'INVALID_SEED_FACULTY_OPT_INS');
}

// Compare against the supplied fields, ignoring storage metadata and omitted schema defaults.
// A stripped field, coerced type or normalized value makes the approved fixture invalid.
function preservesArrayFields(input, doc) {
    if (!Array.isArray(doc)) {
        return false;
    }
    if (input.length !== doc.length) {
        return false;
    }
    return input.every(function (item, index) {
        return preservesFields(item, doc[index]);
    });
}

function preservesObjectKey(input, doc, key) {
    if (key.startsWith('_')) {
        return false;
    }
    if (!Object.hasOwn(doc, key)) {
        return false;
    }
    return preservesFields(input[key], doc[key]);
}

function preservesObjectFields(input, doc) {
    if (!doc || typeof doc !== 'object') {
        return false;
    }
    if (Array.isArray(doc)) {
        return false;
    }
    return Object.keys(input).every(function (key) {
        return preservesObjectKey(input, doc, key);
    });
}

function preservesFields(input, doc) {
    if (Array.isArray(input)) {
        return preservesArrayFields(input, doc);
    }
    if (input && typeof input === 'object') {
        return preservesObjectFields(input, doc);
    }
    return Object.is(input, doc);
}

async function validateFixtureRows(model, rows) {
    for (const row of rows) {
        const document = new model(row);
        await document.validate();
        requireFixture(preservesFields(row, document.toObject({ minimize: false })), 'NONCANONICAL_SEED_FIELDS');
    }
}

module.exports = { validateSeedFixtures: validateSeedFixtures, validateFixtureRows: validateFixtureRows };
