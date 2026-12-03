// import module `database` from `../config/db.js`
const db = require('../config/db.js');

// import Faculty, Student, CourseSection, Slot, and Appointment Mongoose models from `../models/`
const Faculty = require('../models/FacultyModel.js');

const Student = require('../models/StudentModel.js');

const CourseSection = require('../models/CourseSectionModel.js');

const Slot = require('../models/SlotModel.js');

const Appointment = require('../models/AppointmentModel.js');
const projections = require('../utils/projections.js');
const {
    findAppointments,
    findStudentAppointments,
    declineExpiredAppointments,
    findStudentAppointment
} = require('../services/appointmentService.js');

const clock = require('../utils/clock.js');

const presentation = require('../utils/presentation.js');
const enrollment = require('../utils/enrollment.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');
const serializeSlotWrite = require('../utils/serializeSlotWrite.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');
const { isDuplicateKey } = require('../utils/mongoErrors.js');
const appointmentPolicy = require('../../shared/appointmentPolicy.mjs');

// maximum retry attempts when a generated appointment ID collides concurrently
const MAX_ID_RETRIES = 3;

function withoutMongoMetadata(record) {
    if (record == null) return record;
    var result = record.toObject ? record.toObject() : Object.assign({}, record);
    delete result._id;
    delete result.__v;
    return result;
}

function redactOnlineLocations(slots) {
    return slots.map(function (slot) {
        if (slot.mode === 'in-person') return slot;
        return Object.assign({}, slot, { location: '' });
    });
}

/*
    finds an active (`pending` or `confirmed`) appointment holding `slotId`
    ignores requests past their response deadline without writing during this read
*/
async function findActiveSlotHolder(slotId, slot, now) {
    var activeList = await db.findMany(Appointment, {
        slotId: slotId,
        status: { $in: appointmentPolicy.ACTIVE.slice() }
    }, '-__v');

    var holder = null;
    for (var i = 0; i < activeList.length; i++) {
        if (!presentation.shouldAutoDecline(activeList[i], slot, now) && holder == null) {
            holder = activeList[i];
        }
    }
    return holder;
}

/*
    checks if `studentId` already holds an active (`pending` or `confirmed`) appointment
    on the same calendar date with an overlapping time range against `targetSlot`
    ignores appointments past their response deadline without writing during this read
*/
async function findStudentOverlappingAppointment(studentId, targetSlot, now) {
    var activeAppointments = await db.findMany(Appointment, {
        studentId: studentId,
        status: { $in: appointmentPolicy.ACTIVE.slice() }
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
        if (presentation.shouldAutoDecline(appt, s, now)) continue;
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
async function updateManagedAppointment(req, res, config, lockedScope) {
    try {
        var query = { id: req.params.id, studentId: req.actor.id };
        var body = req.body || {};
        var related = await findStudentAppointment(query.id, query.studentId);
        if (related == null) {
            return res.status(404).send({ ok: false, error: 'Appointment not found.' });
        }

        var appointment = related.appointment;
        var slot = related.slot;
        if (lockedScope && (appointment.slotId !== lockedScope.slotId
            || (slot ? slot.facultyId : null) !== lockedScope.facultyId)) {
            return res.status(409).send({ ok: false, error: 'The appointment has changed. Refresh your appointments.' });
        }

        var now = new Date();
        if (presentation.shouldAutoDecline(appointment, slot, now)) {
            await db.updateOne(Appointment, { ...query, status: appointmentPolicy.PENDING }, {
                $set: { status: appointmentPolicy.DECLINED, autoDeclined: true }
            });
            return res.status(409).send({ ok: false, error: config.unavailableError });
        }
        if (!presentation.canManageAppointment(appointment, slot, now)) {
            return res.status(409).send({ ok: false, error: config.unavailableError });
        }

        var updateResult = config.buildUpdate(body, appointment);
        if (updateResult.error) {
            return res.status(400).send({ ok: false, error: updateResult.error });
        }

        // guard against concurrent status transitions with status in the update filter
        var write = await db.updateOne(Appointment, { ...query, status: appointment.status }, { $set: updateResult.fields });
        if (!write.matchedCount) {
            return res.status(409).send({ ok: false, error: 'The appointment status has changed. Refresh your appointments.' });
        }
        var updated = await db.findOne(Appointment, query, '-_id -__v');
        return res.send({ ok: true, appointment: updated });
    } catch (err) {
        return httpErrors.respondError(res, err, config.serverError);
    }
}

async function cancelStudentAppointment(req, res, config) {
    try {
        var studentId = req.actor.id;
        var related = await findStudentAppointment(req.params.id, studentId);
        if (related == null) {
            return res.status(404).send({ ok: false, error: 'Appointment not found.' });
        }

        var facultyId = related.slot ? related.slot.facultyId : null;
        var keys = ['student:' + studentId];
        if (facultyId) keys.push('faculty:' + facultyId);
        return await serializeSlotWrite(keys, function () {
            return updateManagedAppointment(req, res, config, {
                slotId: related.appointment.slotId,
                facultyId: facultyId
            });
        });
    } catch (err) {
        return httpErrors.respondError(res, err, config.serverError);
    }
}

/*
    extracts and trims booking fields from `req.body`
*/
function parseAppointmentBody(rawBody) {
    var body = rawBody || {};
    return {
        slotId: typeof body.slotId === 'string' ? body.slotId.trim() : '',
        consultationType: typeof body.consultationType === 'string' ? body.consultationType.trim() : '',
        courseSectionId: typeof body.courseSectionId === 'string' ? body.courseSectionId.trim() : '',
        subject: typeof body.subject === 'string' ? body.subject.trim() : '',
        topic: typeof body.topic === 'string' ? body.topic.trim() : '',
        description: body.description != null ? String(body.description).trim() : ''
    };
}

async function createStudentAppointment(req, res) {
    var fields = parseAppointmentBody(req.body);
    if (!fields.slotId) {
        return res.status(400).send({ ok: false, reason: 'closed', error: 'Select a valid consultation slot.' });
    }
    if (!['course-specific', 'general'].includes(fields.consultationType)) {
        return res.status(400).send({ ok: false, reason: 'invalid_type', error: 'Choose a consultation type.' });
    }
    if (fields.consultationType === 'course-specific' && !fields.courseSectionId) {
        return res.status(400).send({ ok: false, reason: 'invalid_course', error: 'Choose one of your enrolled courses.' });
    }
    if (fields.consultationType === 'general' && fields.courseSectionId) {
        return res.status(400).send({ ok: false, reason: 'invalid_course', error: 'General consultations cannot include a course section.' });
    }
    if (fields.consultationType === 'general' && !fields.subject) {
        return res.status(400).send({ ok: false, error: 'Enter a subject or course for your consultation.' });
    }
    if (!fields.topic) {
        return res.status(400).send({ ok: false, error: 'Enter a topic so your faculty member can prepare.' });
    }

    var studentId = req.actor.id;
    try {
        // Resolve lock keys before entering the queue, then re-read both records inside it.
        var initialStudent = await db.findOne(Student, { id: studentId }, 'id');
        if (initialStudent == null) {
            return res.status(404).send({ ok: false, error: 'Student account not found.' });
        }
        var initialSlot = await db.findOne(Slot, { id: fields.slotId }, 'id facultyId');
        if (initialSlot == null || !initialSlot.facultyId) {
            return res.status(409).send({ ok: false, reason: 'closed', error: 'This consultation time slot is no longer available.' });
        }

        return await serializeSlotWrite([
            'faculty:' + initialSlot.facultyId,
            'student:' + studentId
        ], async function () {
            try {
                // Reconcile expired requests after reserving the slot and student write keys.
                await declineExpiredAppointments(new Date());
                fields = parseAppointmentBody(req.body);

                var student = await db.findOne(Student, { id: studentId }, 'id enrolledTerm enrolledSectionIds');
                if (student == null) {
                    return res.status(404).send({ ok: false, error: 'Student account not found.' });
                }

                var slot = await db.findOne(Slot, { id: fields.slotId });
                var now = new Date();
                if (slot == null || slot.facultyId !== initialSlot.facultyId
                    || !clock.isFutureSlot(slot, now) || !presentation.isRequestOpen(slot, now)) {
                    return res.status(409).send({ ok: false, reason: 'closed', error: 'This consultation time slot is no longer available.' });
                }

                // Recheck consultation eligibility and class conflicts against current records.
                var allSections = (student.enrolledSectionIds && student.enrolledSectionIds.length)
                    ? await db.findMany(CourseSection, { id: { $in: student.enrolledSectionIds } }, '-_id -__v', { lean: true })
                    : [];
                var enrolled = enrollment.getEnrolledSections(student, allSections);
                var faculty = fields.consultationType === 'general'
                    ? await db.findOne(Faculty, { id: slot.facultyId, offersGeneralConsultations: true }, 'id')
                    : null;
                var selectedSection = fields.courseSectionId
                    ? enrolled.find(function (section) {
                        return section.id === fields.courseSectionId && section.facultyId === slot.facultyId;
                    })
                    : null;
                if (!selectedSection && !faculty) {
                    return res.status(403).send({
                        ok: false,
                        reason: 'not_eligible',
                        error: fields.consultationType === 'general'
                            ? 'This faculty member does not currently offer general consultations.'
                            : 'Choose a course section you are currently enrolled in with this faculty member.'
                    });
                }

                fields.subject = selectedSection ? selectedSection.courseCode : fields.subject;

                var classConflict = enrollment.findClassScheduleConflict(slot, enrolled);
                if (classConflict != null) {
                    return res.status(409).send({
                        ok: false,
                        reason: 'class_conflict',
                        conflictSection: classConflict,
                        error: 'This consultation slot overlaps with your ' + classConflict.courseCode + ' (' + classConflict.section + ') class schedule.'
                    });
                }

                var holder = await findActiveSlotHolder(fields.slotId, slot, now);
                if (holder != null) {
                    return res.status(409).send({ ok: false, reason: 'conflict', error: 'This time slot is already taken.', holder: { slotId: holder.slotId, occupied: true } });
                }

                var overlapping = await findStudentOverlappingAppointment(studentId, slot, now);
                if (overlapping != null) {
                    return res.status(409).send({
                        ok: false,
                        reason: 'student_conflict',
                        error: 'You already have a pending or confirmed consultation during this time.'
                    });
                }

                var created = await insertAppointmentWithRetry({
                    studentId: studentId,
                    slotId: fields.slotId,
                    status: appointmentPolicy.PENDING,
                    consultationType: fields.consultationType,
                    ...(selectedSection ? { courseSectionId: selectedSection.id } : {}),
                    subject: fields.subject,
                    topic: fields.topic,
                    description: fields.description,
                    autoDeclined: false
                });

                if (created != null) {
                    return res.send({
                        ok: true,
                        id: created.id,
                        appointment: withoutMongoMetadata(created)
                    });
                }
                return res.status(500).send({ ok: false, reason: 'error', error: 'Unable to submit consultation request.' });
            } catch (err) {
                if (isDuplicateKey(err, 'slotId')) {
                    return res.status(409).send({ ok: false, reason: 'conflict', error: 'This time slot is already taken.' });
                }
                return httpErrors.respondError(res, err, 'Unable to submit consultation request.');
            }
        });
    } catch (err) {
        return httpErrors.respondError(res, err, 'Unable to submit consultation request.');
    }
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
    getStudentWorkspace: validation.withValidation([
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            var studentId = req.actor.id;

            var student = await db.findOne(Student, { id: studentId }, 'id role name email pronouns avatar program yearLevel enrolledTerm enrolledSectionIds -_id');
            if (student == null) {
                return res.status(404).send({ ok: false, error: 'Student account not found.' });
            }

            var initial = await Promise.all([
                db.findMany(CourseSection, {}, '-_id -__v'),
                findStudentAppointments({ studentId: studentId })
            ]);
            var courseSections = initial[0];
            var myAppointments = initial[1];

            var enrolled = enrollment.getEnrolledSections(student, courseSections);
            var allowedFacultyIds = enrollment.getAllowedFacultyIds(enrolled);
            var optInFaculty = await db.findMany(Faculty, { offersGeneralConsultations: true }, 'id', { lean: true });
            var eligibleFacultyIds = Array.from(new Set(allowedFacultyIds.concat(optInFaculty.map(function (item) { return item.id; }))));

            var mySlotIdSet = {};
            for (var i = 0; i < myAppointments.length; i++) {
                if (myAppointments[i].slotId) {
                    mySlotIdSet[myAppointments[i].slotId] = true;
                }
            }
            var mySlotIds = Object.keys(mySlotIdSet);

            var slots = [];
            if (eligibleFacultyIds.length && mySlotIds.length) {
                slots = await db.findMany(Slot, {
                    $or: [
                        { facultyId: { $in: eligibleFacultyIds } },
                        { id: { $in: mySlotIds } }
                    ]
                }, '-_id -__v');
            } else if (eligibleFacultyIds.length) {
                slots = await db.findMany(Slot, { facultyId: { $in: eligibleFacultyIds } }, '-_id -__v');
            } else if (mySlotIds.length) {
                slots = await db.findMany(Slot, { id: { $in: mySlotIds } }, '-_id -__v');
            }

            var slotIds = slots.map(function (s) { return s.id; });
            var activeSlotAppointments = slotIds.length
                ? await findAppointments({
                    slotId: { $in: slotIds },
                    status: { $in: appointmentPolicy.ACTIVE.slice() }
                }, null, slots)
                : [];

            var mergedAppointments = [];
            for (var j = 0; j < myAppointments.length; j++) {
                mergedAppointments.push(myAppointments[j]);
            }
            var occupiedSlots = activeSlotAppointments.filter(function (appointment) {
                return appointmentPolicy.ACTIVE.includes(appointment.status);
            }).map(function (appointment) {
                return { slotId: appointment.slotId, occupied: true };
            });

            var facultyIdSet = {};
            for (var f1 = 0; f1 < allowedFacultyIds.length; f1++) {
                facultyIdSet[allowedFacultyIds[f1]] = true;
            }
            for (var f0 = 0; f0 < optInFaculty.length; f0++) facultyIdSet[optInFaculty[f0].id] = true;
            for (var f2 = 0; f2 < slots.length; f2++) {
                if (slots[f2].facultyId) {
                    facultyIdSet[slots[f2].facultyId] = true;
                }
            }
            var facultyIds = Object.keys(facultyIdSet);
            var facultyDocs = facultyIds.length
                ? await db.findMany(Faculty, { id: { $in: facultyIds } }, projections.PUBLIC_FACULTY_PROJECTION, { lean: true })
                : [];
            var faculty = enrollment.attachFacultyTeachingFields(facultyDocs, courseSections);

            return res.send({
                ok: true,
                student: student,
                faculty: faculty,
                slots: redactOnlineLocations(slots),
                appointments: mergedAppointments,
                occupiedSlots: occupiedSlots,
                courseSections: courseSections
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load student workspace.');
        }
    }),

    /*
        executed when client requests `GET /api/student/appointments`
        returns appointments filtered by optional `req.query.status` for the current student
    */
    getStudentAppointments: validation.withValidation([
        validation.validateQuery(['status'], [], { status: 20 }, validation.statusQueryCheck)
    ], async function (req, res) {
        try {
            var query = { studentId: req.actor.id };
            var appointments = await findStudentAppointments(query, req.query.status);
            return res.send(appointments);
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to retrieve appointments.');
        }
    }),

    /*
        executed when client requests `GET /api/student/courses`
        returns available course sections for the term along with the student's enrolled section IDs
    */
    getStudentCourses: validation.withValidation([
        validation.validateQuery(['term'], [], { term: 120 }, validation.termQueryCheck)
    ], async function (req, res) {
        try {
            var studentId = req.actor.id;
            var requestedTerm = typeof req.query.term === 'string' ? req.query.term.trim() : '';

            var student = await db.findOne(Student, { id: studentId }, 'id enrolledTerm enrolledSectionIds -_id');
            if (!student) return res.status(404).send({ ok: false, error: 'Student account not found.' });
            var term = requestedTerm || (student && student.enrolledTerm) || classPolicy.CURRENT_TERM;
            var allSections = await db.findMany(CourseSection, term ? { term: term } : {}, '-_id -__v');

            return res.send({
                ok: true,
                term: term,
                enrolledSectionIds: (student && Array.isArray(student.enrolledSectionIds)) ? student.enrolledSectionIds : [],
                courseSections: allSections
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load enrolled courses.');
        }
    }),

    /*
        executed when client sends AJAX `GET /api/getCheckSlot`
        checks whether `req.query.slotId` is open for the current student, including enrollment conflicts
    */
    getCheckSlot: validation.withValidation([
        validation.validateQuery(['slotId'], ['slotId'], { slotId: 80 }, validation.slotIdQueryCheck)
    ], async function (req, res) {
        try {
            var slotId = typeof req.query.slotId === 'string' ? req.query.slotId.trim() : '';
            var studentId = req.actor.id;

            var slot = await db.findOne(Slot, { id: slotId }, '-_id -__v', { lean: true });
            if (slot == null) {
                return res.send({ available: false, slot: null, holder: null, studentConflict: false, isTermFaculty: false, classConflict: null, consultationTypes: [], eligibleCourseSections: [] });
            }

            var now = new Date();
            var holder = await findActiveSlotHolder(slotId, slot, now);
            var conflictAppt = await findStudentOverlappingAppointment(studentId, slot, now);

            var isTermFaculty = false;
            var classConflict = null;
            var eligibleCourseSections = [];
            var student = await db.findOne(Student, { id: studentId }, 'id enrolledTerm enrolledSectionIds -_id');
            if (student != null) {
                var allSections = (student.enrolledSectionIds && student.enrolledSectionIds.length)
                    ? await db.findMany(CourseSection, { id: { $in: student.enrolledSectionIds } }, '-_id -__v', { lean: true })
                    : [];
                var enrolled = enrollment.getEnrolledSections(student, allSections);
                eligibleCourseSections = enrolled.filter(function (section) {
                    return section.facultyId === slot.facultyId;
                }).map(function (section) {
                    return { id: section.id, courseCode: section.courseCode, courseName: section.courseName, section: section.section };
                });
                isTermFaculty = eligibleCourseSections.length > 0;
                classConflict = enrollment.findClassScheduleConflict(slot, enrolled);
            }
            var faculty = await db.findOne(Faculty, { id: slot.facultyId }, 'id offersGeneralConsultations');
            var consultationTypes = [];
            if (eligibleCourseSections.length) consultationTypes.push('course-specific');
            if (faculty && faculty.offersGeneralConsultations === true) consultationTypes.push('general');

            var available = Boolean(
                clock.isFutureSlot(slot, now)
                && presentation.isRequestOpen(slot, now)
                && holder == null
            );

            const safeSlot = Object.assign({}, slot);
            if (safeSlot.mode !== 'in-person') safeSlot.location = '';
            return res.send({
                available: available,
                slot: safeSlot,
                holder: holder ? { slotId: holder.slotId, occupied: true } : null,
                studentConflict: Boolean(conflictAppt),
                isTermFaculty: isTermFaculty,
                classConflict: classConflict,
                consultationTypes: consultationTypes,
                eligibleCourseSections: eligibleCourseSections
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to check slot availability.');
        }
    }),

    /*
        executed when client submits `POST /api/appointments`
        validates student identity, slot openness, slot holder, and cross-faculty student overlap before inserting
    */
    postCreateAppointment: validation.withValidation([
        validation.validateBody(
            ['slotId', 'consultationType', 'courseSectionId', 'subject', 'topic', 'description'],
            ['slotId', 'consultationType', 'topic'],
            { slotId: 80, consultationType: 20, courseSectionId: 80, subject: 120, topic: 160, description: 1000 },
            validation.appointmentCreateCheck
        )
    ], function (req, res) {
        return createStudentAppointment(req, res);
    }),

    /*
        executed when client submits `POST /api/appointments/:id/topic`
        updates subject, topic, and optional description on an owned active appointment
    */
    postUpdateTopic: validation.withValidation([
        validation.validateIdParam,
        validation.validateBody(
            ['subject', 'topic', 'description'],
            ['topic'],
            { subject: 120, topic: 160, description: 1000 },
            validation.topicUpdateCheck
        )
    ], function (req, res) {
        return updateManagedAppointment(req, res, {
                unavailableError: 'Topics can only be changed before a pending or confirmed consultation starts.',
                serverError: 'Unable to update consultation topic.',
                buildUpdate: function (body, appointment) {
                    var subject = typeof body.subject === 'string' ? body.subject.trim() : '';
                    var topic = typeof body.topic === 'string' ? body.topic.trim() : '';
                    if (!topic) return { error: 'A topic is required.' };
                    if (appointment.consultationType === 'course-specific') subject = appointment.subject;
                    else if (!subject) return { error: 'A subject is required.' };
                    return { fields: { subject: subject, topic: topic, description: body.description != null ? String(body.description).trim() : '' } };
                }
        });
    }),

    /*
        executed when client submits `POST /api/appointments/:id/delete-topic`
        clears topic and description fields on an owned active appointment
    */
    postDeleteTopic: validation.withValidation([
        validation.validateIdParam,
        validation.validateBody([], [], {})
    ], function (req, res) {
        return updateManagedAppointment(req, res, {
            unavailableError: 'Topics can only be changed before a pending or confirmed consultation starts.',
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
    }),

    /*
        executed when client submits `POST /api/appointments/:id/cancel`
        transitions an owned active appointment to `cancelled` before its start time
    */
    postCancelAppointment: validation.withValidation([
        validation.validateIdParam,
        validation.validateBody([], [], {})
    ], function (req, res) {
        var config = {
            unavailableError: 'Appointments can only be cancelled before they start.',
            serverError: 'Unable to cancel appointment.',
            buildUpdate: function () {
                return {
                    fields: { status: appointmentPolicy.CANCELLED }
                };
            }
        };
        return cancelStudentAppointment(req, res, config);
    })

};

module.exports = studentController;