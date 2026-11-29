// import module `database` from `../models/db.js`
const db = require('../models/db.js');

// import Faculty, Student, CourseSection, Slot, and Appointment Mongoose models from `../models/`
const Faculty = require('../models/FacultyModel.js');

const Student = require('../models/StudentModel.js');

const CourseSection = require('../models/CourseSectionModel.js');

const Slot = require('../models/SlotModel.js');

const Appointment = require('../models/AppointmentModel.js');
const constants = require('../models/constants.js');
const { findAppointments } = require('../models/appointmentExpiry.js');

const clock = require('../utils/clock.js');

const presentation = require('../utils/presentation.js');
const enrollment = require('../utils/enrollment.js');
const serializeSlotWrite = require('../utils/serializeSlotWrite.js');

// maximum retry attempts when a generated appointment ID collides concurrently
const MAX_ID_RETRIES = 3;

/*
    checks whether a MongoDB error is a duplicate-key error (code 11000) for a given field
*/
function isDuplicateKey(err, field) {
    if (!err || err.code !== 11000) {
        return false;
    }
    if (err.keyPattern && err.keyPattern[field]) {
        return true;
    }
    return typeof err.message === 'string' && err.message.indexOf(field) !== -1;
}

/*
    finds an active (`pending` or `confirmed`) appointment holding `slotId`
    persists auto-decline in MongoDB for any expired `pending` requests encountered
*/
async function findActiveSlotHolder(slotId, slot, now) {
    var activeList = await db.findMany(Appointment, {
        slotId: slotId,
        status: { $in: ['pending', 'confirmed'] }
    }, '-__v');

    var holder = null;
    for (var i = 0; i < activeList.length; i++) {
        if (presentation.shouldAutoDecline(activeList[i], slot, now)) {
            await db.updateOne(Appointment, { id: activeList[i].id, status: 'pending' }, {
                $set: { status: 'declined', autoDeclined: true }
            });
        } else if (holder == null) {
            holder = activeList[i];
        }
    }
    return holder;
}

/*
    checks if `studentId` already holds an active (`pending` or `confirmed`) appointment
    on the same calendar date with an overlapping time range against `targetSlot`
    persists auto-decline in MongoDB for any expired `pending` appointments encountered
*/
async function findStudentOverlappingAppointment(studentId, targetSlot, now) {
    var activeAppointments = await db.findMany(Appointment, {
        studentId: studentId,
        status: { $in: ['pending', 'confirmed'] }
    }, '-__v');

    if (!activeAppointments.length) {
        return null;
    }

    var slotIds = activeAppointments.map(function (a) {
        return a.slotId;
    });
    var slots = await db.findMany(Slot, { id: { $in: slotIds } }, '-__v');
    var slotById = {};
    for (var i = 0; i < slots.length; i++) {
        slotById[slots[i].id] = slots[i];
    }

    var conflict = null;
    for (var j = 0; j < activeAppointments.length; j++) {
        var appt = activeAppointments[j];
        var s = slotById[appt.slotId] || null;
        if (presentation.shouldAutoDecline(appt, s, now)) {
            await db.updateOne(Appointment, { id: appt.id, status: 'pending' }, {
                $set: { status: 'declined', autoDeclined: true }
            });
            continue;
        }
        if (s != null && s.date === targetSlot.date && s.start < targetSlot.end && targetSlot.start < s.end) {
            if (conflict == null) {
                conflict = appt;
            }
        }
    }

    return conflict;
}

/*
    inserts a new appointment document and retries on duplicate generated `id` collisions
*/
async function insertAppointmentWithRetry(docFields) {
    for (var attempt = 0; attempt < MAX_ID_RETRIES; attempt++) {
        var allAppointments = await db.findMany(Appointment, {}, 'id');
        var appointmentId = presentation.nextAppointmentId(allAppointments);
        try {
            return await db.insertOne(Appointment, Object.assign({ id: appointmentId }, docFields));
        } catch (err) {
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) {
                continue;
            }
            throw err;
        }
    }
    return null;
}

/*
    shared helper for student topic updates, topic deletion, and appointment cancellation
    enforces student ownership, persists expired pending auto-declines, and applies optimistic status checks
*/
async function updateManagedAppointment(req, res, config) {
    try {
        var query = { id: req.params.id };
        var body = req.body || {};
        var appointment = await db.findOne(Appointment, query);

        if (appointment == null) {
            return res.send({ ok: false, error: 'Appointment not found.' });
        }

        // enforce student ownership on every appointment mutation
        var studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
        if (!studentId || appointment.studentId !== studentId) {
            return res.send({ ok: false, error: 'You can only manage your own appointments.' });
        }

        var slot = await db.findOne(Slot, { id: appointment.slotId });
        var now = new Date();
        if (presentation.shouldAutoDecline(appointment, slot, now)) {
            await db.updateOne(Appointment, { id: appointment.id, status: 'pending' }, {
                $set: { status: 'declined', autoDeclined: true }
            });
            return res.send({ ok: false, error: config.unavailableError });
        }
        if (!presentation.canManageAppointment(appointment, slot, now)) {
            return res.send({ ok: false, error: config.unavailableError });
        }

        var updateResult = config.buildUpdate(body);
        if (updateResult.error) {
            return res.send({ ok: false, error: updateResult.error });
        }

        // guard against concurrent status transitions with status in the update filter
        var write = await db.updateOne(Appointment, { ...query, status: appointment.status }, { $set: updateResult.fields });
        if (!write.matchedCount) {
            return res.send({ ok: false, error: 'The appointment status has changed. Refresh your appointments.' });
        }
        var updated = await db.findOne(Appointment, query, '-__v');
        return res.send({ ok: true, appointment: updated });
    } catch (err) {
        console.error(config.logMessage, err);
        return res.status(500).send({ ok: false, error: config.serverError });
    }
}

/*
    extracts and trims booking fields from `req.body`
*/
function parseAppointmentBody(rawBody) {
    var body = rawBody || {};
    return {
        studentId: typeof body.studentId === 'string' ? body.studentId.trim() : '',
        slotId: typeof body.slotId === 'string' ? body.slotId.trim() : '',
        subject: typeof body.subject === 'string' ? body.subject.trim() : '',
        topic: typeof body.topic === 'string' ? body.topic.trim() : '',
        description: body.description != null ? String(body.description).trim() : ''
    };
}

/*
    defines an object which contains functions executed as callback
    of each route for student appointment viewing, availability checks, and booking mutations
*/
const studentController = {

    /*
        executed when client requests `GET /api/student/workspace`
        loads live MongoDB data scoped to the signed-in student's courses, term faculty, slots, and appointments
    */
    getStudentWorkspace: async function (req, res) {
        try {
            var studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
            if (!studentId) {
                return res.status(400).send({ ok: false, error: 'Student ID is required.' });
            }

            var student = await db.findOne(Student, { id: studentId }, '-pw -__v');
            if (student == null) {
                return res.status(404).send({ ok: false, error: 'Student account not found.' });
            }

            var initial = await Promise.all([
                db.findMany(CourseSection, {}, '-__v'),
                findAppointments({ studentId: studentId })
            ]);
            var courseSections = initial[0];
            var myAppointments = initial[1];

            var enrolled = enrollment.getEnrolledSections(student, courseSections);
            var allowedFacultyIds = enrollment.getAllowedFacultyIds(enrolled);

            var mySlotIdSet = {};
            for (var i = 0; i < myAppointments.length; i++) {
                if (myAppointments[i].slotId) {
                    mySlotIdSet[myAppointments[i].slotId] = true;
                }
            }
            var mySlotIds = Object.keys(mySlotIdSet);

            var slots = [];
            if (allowedFacultyIds.length && mySlotIds.length) {
                slots = await db.findMany(Slot, {
                    $or: [
                        { facultyId: { $in: allowedFacultyIds } },
                        { id: { $in: mySlotIds } }
                    ]
                }, '-__v');
            } else if (allowedFacultyIds.length) {
                slots = await db.findMany(Slot, { facultyId: { $in: allowedFacultyIds } }, '-__v');
            } else if (mySlotIds.length) {
                slots = await db.findMany(Slot, { id: { $in: mySlotIds } }, '-__v');
            }

            var slotIds = slots.map(function (s) { return s.id; });
            var activeSlotAppointments = slotIds.length
                ? await findAppointments({
                    slotId: { $in: slotIds },
                    status: { $in: ['pending', 'confirmed'] }
                }, null, slots)
                : [];

            var appointmentMap = {};
            var mergedAppointments = [];
            for (var j = 0; j < myAppointments.length; j++) {
                appointmentMap[myAppointments[j].id] = true;
                mergedAppointments.push(myAppointments[j]);
            }
            for (var k = 0; k < activeSlotAppointments.length; k++) {
                if (!appointmentMap[activeSlotAppointments[k].id]) {
                    appointmentMap[activeSlotAppointments[k].id] = true;
                    mergedAppointments.push(activeSlotAppointments[k]);
                }
            }

            var facultyIdSet = {};
            for (var f1 = 0; f1 < allowedFacultyIds.length; f1++) {
                facultyIdSet[allowedFacultyIds[f1]] = true;
            }
            for (var f2 = 0; f2 < slots.length; f2++) {
                if (slots[f2].facultyId) {
                    facultyIdSet[slots[f2].facultyId] = true;
                }
            }
            for (var f3 = 0; f3 < courseSections.length; f3++) {
                if (courseSections[f3].facultyId) {
                    facultyIdSet[courseSections[f3].facultyId] = true;
                }
            }
            var facultyIds = Object.keys(facultyIdSet);
            var facultyDocs = facultyIds.length
                ? await db.findMany(Faculty, { id: { $in: facultyIds } }, constants.USER_SUMMARY_PROJECTION, { lean: true })
                : [];
            var faculty = enrollment.attachFacultyTeachingFields(facultyDocs, courseSections);

            return res.send({
                ok: true,
                student: student,
                faculty: faculty,
                slots: slots,
                appointments: mergedAppointments,
                courseSections: courseSections
            });
        } catch (err) {
            console.error('Error loading student workspace:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to load student workspace from the database.'
            });
        }
    },

    /*
        executed when client requests `GET /api/student/appointments`
        returns appointments filtered by optional `req.query.studentId` and `req.query.status`
    */
    getStudentAppointments: async function (req, res) {
        try {
            var query = {};
            if (req.query.studentId) {
                query.studentId = req.query.studentId;
            }
            var appointments = await findAppointments(query, req.query.status);
            return res.send(appointments);
        } catch (err) {
            console.error('Error retrieving student appointments:', err);
            return res.status(500).send([]);
        }
    },

    /*
        executed when client requests `GET /api/student/courses`
        returns available course sections for the term along with the student's enrolled section IDs
    */
    getStudentCourses: async function (req, res) {
        try {
            var studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
            var requestedTerm = typeof req.query.term === 'string' ? req.query.term.trim() : '';

            var student = studentId ? await db.findOne(Student, { id: studentId }, '-pw -__v') : null;
            var term = requestedTerm || (student && student.enrolledTerm) || 'Term 1, AY 2026–2027';
            var allSections = await db.findMany(CourseSection, term ? { term: term } : {}, '-__v');

            return res.send({
                ok: true,
                term: term,
                enrolledSectionIds: (student && Array.isArray(student.enrolledSectionIds)) ? student.enrolledSectionIds : [],
                courseSections: allSections
            });
        } catch (err) {
            console.error('Error loading student courses:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to load enrolled courses.'
            });
        }
    },

    /*
        executed when client submits `POST /api/student/courses`
        saves the student's selected term and enrolled course section IDs to MongoDB
    */
    postSaveStudentCourses: async function (req, res) {
        try {
            var body = req.body || {};
            var studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
            var term = typeof body.term === 'string' && body.term.trim() ? body.term.trim() : 'Term 1, AY 2026–2027';
            var rawSectionIds = Array.isArray(body.sectionIds) ? body.sectionIds : [];

            if (!studentId) {
                return res.send({ ok: false, error: 'Sign in as a student to update enrolled courses.' });
            }

            var student = await db.findOne(Student, { id: studentId }, '-pw -__v');
            if (student == null) {
                return res.send({ ok: false, error: 'Student account not found.' });
            }

            // validate submitted section IDs against existing sections for the chosen term
            var termSections = await db.findMany(CourseSection, { term: term }, '-__v');
            var validIdSet = {};
            for (var i = 0; i < termSections.length; i++) {
                validIdSet[termSections[i].id] = true;
            }
            var uniqueSectionIds = [];
            var seen = {};
            for (var j = 0; j < rawSectionIds.length; j++) {
                var secId = typeof rawSectionIds[j] === 'string' ? rawSectionIds[j].trim() : '';
                if (secId && validIdSet[secId] && !seen[secId]) {
                    seen[secId] = true;
                    uniqueSectionIds.push(secId);
                }
            }

            await db.updateOne(Student, { id: studentId }, {
                $set: {
                    enrolledTerm: term,
                    enrolledSectionIds: uniqueSectionIds
                }
            });

            var updatedStudent = await db.findOne(Student, { id: studentId }, '-pw -__v');
            return res.send({
                ok: true,
                term: term,
                enrolledSectionIds: uniqueSectionIds,
                student: updatedStudent
            });
        } catch (err) {
            console.error('Error saving student courses:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to save enrolled courses right now.'
            });
        }
    },

    /*
        executed when client sends AJAX `GET /api/getCheckSlot`
        checks whether `req.query.slotId` is open and unbooked, and checks optional `req.query.studentId`
        for overlapping appointments, term-faculty eligibility, and class schedule conflicts
    */
    getCheckSlot: async function (req, res) {
        try {
            var slotId = typeof req.query.slotId === 'string' ? req.query.slotId.trim() : '';
            var studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
            if (!slotId) {
                return res.send({ available: false, slot: null, holder: null, studentConflict: false, isTermFaculty: true, classConflict: null });
            }

            var slot = await db.findOne(Slot, { id: slotId }, '-__v');
            if (slot == null) {
                return res.send({ available: false, slot: null, holder: null, studentConflict: false, isTermFaculty: true, classConflict: null });
            }

            var now = new Date();
            var holder = await findActiveSlotHolder(slotId, slot, now);
            var conflictAppt = studentId ? await findStudentOverlappingAppointment(studentId, slot, now) : null;

            var isTermFaculty = true;
            var classConflict = null;
            if (studentId) {
                var student = await db.findOne(Student, { id: studentId }, '-pw -__v');
                if (student != null) {
                    var allSections = await db.findMany(CourseSection, {}, '-__v');
                    var enrolled = enrollment.getEnrolledSections(student, allSections);
                    var allowedFacultyIds = enrollment.getAllowedFacultyIds(enrolled);
                    isTermFaculty = allowedFacultyIds.indexOf(slot.facultyId) !== -1;
                    classConflict = enrollment.findClassScheduleConflict(slot, enrolled);
                }
            }

            var available = Boolean(
                clock.isFutureSlot(slot, now)
                && presentation.isRequestOpen(slot, now)
                && holder == null
            );

            return res.send({
                available: available,
                slot: slot,
                holder: holder,
                studentConflict: Boolean(conflictAppt),
                isTermFaculty: isTermFaculty,
                classConflict: classConflict
            });
        } catch (err) {
            console.error('Error checking slot availability:', err);
            return res.status(500).send({
                available: false,
                slot: null,
                holder: null,
                studentConflict: false,
                isTermFaculty: true,
                classConflict: null
            });
        }
    },

    /*
        executed when client submits `POST /api/appointments`
        validates student identity, slot openness, slot holder, and cross-faculty student overlap before inserting
    */
    postCreateAppointment: serializeSlotWrite(async function (req, res) {
        try {
            var fields = parseAppointmentBody(req.body);
            if (!fields.studentId) {
                return res.send({ ok: false, error: 'Sign in as a student to request a consultation.' });
            }
            if (!fields.slotId) {
                return res.send({ ok: false, reason: 'closed', error: 'Select a valid consultation slot.' });
            }
            if (!fields.subject) {
                return res.send({ ok: false, error: 'Enter a subject or course for your consultation.' });
            }
            if (!fields.topic) {
                return res.send({ ok: false, error: 'Enter a topic so your faculty member can prepare.' });
            }

            // verify that the referenced student exists in MongoDB
            var student = await db.findOne(Student, { id: fields.studentId }, '-pw -__v');
            if (student == null) {
                return res.send({ ok: false, error: 'Sign in as a student to request a consultation.' });
            }

            var slot = await db.findOne(Slot, { id: fields.slotId });
            var now = new Date();

            if (slot == null || !clock.isFutureSlot(slot, now) || !presentation.isRequestOpen(slot, now)) {
                return res.send({ ok: false, reason: 'closed' });
            }

            // enforce term-faculty mapping and student class schedule conflict checks
            var allSections = await db.findMany(CourseSection, {}, '-__v');
            var enrolled = enrollment.getEnrolledSections(student, allSections);
            var allowedFacultyIds = enrollment.getAllowedFacultyIds(enrolled);
            if (allowedFacultyIds.indexOf(slot.facultyId) === -1) {
                return res.send({
                    ok: false,
                    reason: 'not_term_faculty',
                    error: 'You can only request consultations with faculty teaching your enrolled courses for this term.'
                });
            }

            var classConflict = enrollment.findClassScheduleConflict(slot, enrolled);
            if (classConflict != null) {
                return res.send({
                    ok: false,
                    reason: 'class_conflict',
                    conflictSection: classConflict,
                    error: 'This consultation slot overlaps with your ' + classConflict.courseCode + ' (' + classConflict.section + ') class schedule.'
                });
            }

            // ensure no active appointment already holds the target slot
            var holder = await findActiveSlotHolder(fields.slotId, slot, now);
            if (holder != null) {
                return res.send({ ok: false, reason: 'conflict', holder: holder });
            }

            // prevent cross-faculty student double-booking during the same date and time window
            var overlapping = await findStudentOverlappingAppointment(fields.studentId, slot, now);
            if (overlapping != null) {
                return res.send({
                    ok: false,
                    reason: 'student_conflict',
                    error: 'You already have a pending or confirmed consultation during this time.'
                });
            }

            var created = await insertAppointmentWithRetry({
                studentId: fields.studentId,
                slotId: fields.slotId,
                status: 'pending',
                subject: fields.subject,
                topic: fields.topic,
                description: fields.description,
                autoDeclined: false
            });

            if (created != null) {
                return res.send({
                    ok: true,
                    id: created.id,
                    appointment: created
                });
            }

            return res.status(500).send({
                ok: false,
                reason: 'error',
                error: 'Unable to submit consultation request.'
            });
        } catch (err) {
            if (isDuplicateKey(err, 'slotId')) {
                return res.send({ ok: false, reason: 'conflict' });
            }
            console.error('Error creating appointment:', err);
            return res.status(500).send({
                ok: false,
                reason: 'error',
                error: 'Unable to submit consultation request.'
            });
        }
    }),

    /*
        executed when client submits `POST /api/appointments/:id/topic`
        updates subject, topic, and optional description on an owned active appointment
    */
    postUpdateTopic: function (req, res) {
        return updateManagedAppointment(req, res, {
            unavailableError: 'Topics can only be changed before a pending or confirmed consultation starts.',
            logMessage: 'Error updating consultation topic:',
            serverError: 'Unable to update consultation topic.',
            buildUpdate: function (body) {
                var subject = typeof body.subject === 'string' ? body.subject.trim() : '';
                var topic = typeof body.topic === 'string' ? body.topic.trim() : '';
                if (!subject || !topic) {
                    return { error: 'Subject and topic are required.' };
                }
                return {
                    fields: {
                        subject: subject,
                        topic: topic,
                        description: body.description != null ? String(body.description).trim() : ''
                    }
                };
            }
        });
    },

    /*
        executed when client submits `POST /api/appointments/:id/delete-topic`
        clears topic and description fields on an owned active appointment
    */
    postDeleteTopic: function (req, res) {
        return updateManagedAppointment(req, res, {
            unavailableError: 'Topics can only be changed before a pending or confirmed consultation starts.',
            logMessage: 'Error deleting consultation topic:',
            serverError: 'Unable to delete consultation topic.',
            buildUpdate: function () {
                return {
                    fields: {
                        topic: null,
                        description: null
                    }
                };
            }
        });
    },

    /*
        executed when client submits `POST /api/appointments/:id/cancel`
        transitions an owned active appointment to `cancelled` before its start time
    */
    postCancelAppointment: function (req, res) {
        return updateManagedAppointment(req, res, {
            unavailableError: 'Appointments can only be cancelled before they start.',
            logMessage: 'Error cancelling appointment:',
            serverError: 'Unable to cancel appointment.',
            buildUpdate: function () {
                return {
                    fields: { status: 'cancelled' }
                };
            }
        });
    }

};

/*
    exports the object `studentController` (defined above)
    when another script exports from this file
*/
module.exports = studentController;
