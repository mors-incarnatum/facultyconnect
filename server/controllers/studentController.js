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
    findStudentAppointment,
    evaluateBookingEligibility
} = require('../services/appointmentService.js');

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

function trimField(value) {
    if (typeof value === 'string') {
        return value.trim();
    }
    return '';
}

function withoutMongoMetadata(record) {
    if (record == null) {
        return record;
    }
    let result = Object.assign({}, record);
    if (record.toObject) {
        result = record.toObject();
    }
    delete result._id;
    delete result.__v;
    return result;
}

function redactSlotLocation(slot) {
    const safeSlot = Object.assign({}, slot);
    if (safeSlot.mode !== 'in-person') {
        safeSlot.location = '';
    }
    return safeSlot;
}

function redactOnlineLocations(slots) {
    return slots.map(redactSlotLocation);
}

/*
    loads active appointments for the target slot and student and attaches each
    appointment's Slot document so pure booking eligibility can evaluate overlaps
*/
async function loadActiveAppointmentsWithSlots(studentId, targetSlot) {
    const activeAppointments = await db.findMany(Appointment, {
        status: { $in: appointmentPolicy.ACTIVE.slice() },
        $or: [{ slotId: targetSlot.id }, { studentId: studentId }]
    }, '-__v', { lean: true });

    if (!activeAppointments.length) {
        return [];
    }
    const extraSlotIds = Array.from(new Set(activeAppointments.map(function (appt) {
        return appt.slotId;
    }))).filter(function (id) {
        return id && id !== targetSlot.id;
    });
    let extraSlots = [];
    if (extraSlotIds.length) {
        extraSlots = await db.findMany(Slot, { id: { $in: extraSlotIds } }, '-__v', { lean: true });
    }

    const slotById = new Map();
    slotById.set(targetSlot.id, targetSlot);
    extraSlots.forEach(function (item) {
        slotById.set(item.id, item);
    });
    return activeAppointments.map(function (appt) {
        return Object.assign({}, appt, { slot: slotById.get(appt.slotId) || null });
    });
}

async function loadStudentSections(student) {
    if (!student || !Array.isArray(student.enrolledSectionIds)) {
        return [];
    }
    if (!student.enrolledSectionIds.length) {
        return [];
    }
    return await db.findMany(
        CourseSection,
        { id: { $in: student.enrolledSectionIds } },
        '-_id -__v',
        { lean: true }
    );
}

async function loadBookingContext(studentId, student, slot) {
    const [allSections, faculty, activeAppointments] = await Promise.all([
        loadStudentSections(student),
        db.findOne(Faculty, { id: slot.facultyId }, 'id offersGeneralConsultations', { lean: true }),
        loadActiveAppointmentsWithSlots(studentId, slot)
    ]);
    return {
        allSections: allSections,
        faculty: faculty,
        activeAppointments: activeAppointments
    };
}

/*
    inserts a new appointment document and retries on duplicate generated `id` collisions
*/
async function insertAppointmentWithRetry(docFields) {
    for (let attempt = 0; attempt < MAX_ID_RETRIES; attempt += 1) {
        const allAppointments = await db.findMany(Appointment, {}, 'id');
        const appointmentId = presentation.nextAppointmentId(allAppointments);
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

function hasLockedScopeChanged(appointment, slot, lockedScope) {
    if (!lockedScope) {
        return false;
    }
    if (appointment.slotId !== lockedScope.slotId) {
        return true;
    }
    let slotFacultyId = null;
    if (slot) {
        slotFacultyId = slot.facultyId;
    }
    return slotFacultyId !== lockedScope.facultyId;
}

async function checkManagedAppointmentAvailability(query, appointment, slot, config) {
    const now = new Date();
    if (presentation.shouldAutoDecline(appointment, slot, now)) {
        await db.updateOne(Appointment, { ...query, status: appointmentPolicy.PENDING }, {
            $set: { status: appointmentPolicy.DECLINED, autoDeclined: true }
        });
        return config.unavailableError;
    }
    if (!presentation.canManageAppointment(appointment, slot, now)) {
        return config.unavailableError;
    }
    return '';
}

async function persistManagedAppointmentUpdate(query, appointment, fields, res) {
    // guard against concurrent status transitions with status in the update filter
    const write = await db.updateOne(Appointment, { ...query, status: appointment.status }, { $set: fields });
    if (!write.matchedCount) {
        return res.status(409).send({ ok: false, error: 'The appointment status has changed. Refresh your appointments.' });
    }
    const updated = await db.findOne(Appointment, query, '-_id -__v');
    return res.send({ ok: true, appointment: updated });
}

/*
    shared helper for student topic updates, topic deletion, and appointment cancellation
    enforces student ownership, persists expired pending auto-declines, and applies optimistic status checks
*/
async function updateManagedAppointment(req, res, config, lockedScope) {
    try {
        const query = { id: req.params.id, studentId: req.actor.id };
        const related = await findStudentAppointment(query.id, query.studentId);
        if (related == null) {
            return res.status(404).send({ ok: false, error: 'Appointment not found.' });
        }
        const appointment = related.appointment;
        if (hasLockedScopeChanged(appointment, related.slot, lockedScope)) {
            return res.status(409).send({ ok: false, error: 'The appointment has changed. Refresh your appointments.' });
        }
        const unavailableError = await checkManagedAppointmentAvailability(query, appointment, related.slot, config);
        if (unavailableError) {
            return res.status(409).send({ ok: false, error: unavailableError });
        }
        const updateResult = config.buildUpdate(req.body || {}, appointment);
        if (updateResult.error) {
            return res.status(400).send({ ok: false, error: updateResult.error });
        }
        return await persistManagedAppointmentUpdate(query, appointment, updateResult.fields, res);
    } catch (err) {
        return httpErrors.respondError(res, err, config.serverError);
    }
}

async function cancelStudentAppointment(req, res, config) {
    try {
        const studentId = req.actor.id;
        const related = await findStudentAppointment(req.params.id, studentId);
        if (related == null) {
            return res.status(404).send({ ok: false, error: 'Appointment not found.' });
        }

        let facultyId = null;
        if (related.slot) {
            facultyId = related.slot.facultyId;
        }
        const keys = ['student:' + studentId];
        if (facultyId) {
            keys.push('faculty:' + facultyId);
        }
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
    const body = rawBody || {};
    let description = '';
    if (body.description != null) {
        description = String(body.description).trim();
    }
    return {
        slotId: trimField(body.slotId),
        consultationType: trimField(body.consultationType),
        courseSectionId: trimField(body.courseSectionId),
        subject: trimField(body.subject),
        topic: trimField(body.topic),
        description: description
    };
}

function findMatchingEligibleSection(eligibility, fields) {
    if (fields.consultationType !== 'course-specific' || !fields.courseSectionId) {
        return null;
    }
    return eligibility.eligibleCourseSections.find(function (section) {
        return section.id === fields.courseSectionId;
    }) || null;
}

function resolveTypeEligibilityRejection(eligibility, fields, selectedSection) {
    if (fields.consultationType === 'general') {
        if (eligibility.offersGeneral) {
            return null;
        }
        return {
            status: 403,
            body: {
                ok: false,
                reason: 'not_eligible',
                error: 'This faculty member does not currently offer general consultations.'
            }
        };
    }
    if (selectedSection) {
        return null;
    }
    return {
        status: 403,
        body: {
            ok: false,
            reason: 'not_eligible',
            error: 'Choose a course section you are currently enrolled in with this faculty member.'
        }
    };
}

function resolveConflictRejection(eligibility) {
    if (eligibility.classConflict != null) {
        const conflict = eligibility.classConflict;
        return {
            status: 409,
            body: {
                ok: false,
                reason: 'class_conflict',
                conflictSection: conflict,
                error: `This consultation slot overlaps with your ${conflict.courseCode} (${conflict.section}) class schedule.`
            }
        };
    }
    if (eligibility.holder != null) {
        return {
            status: 409,
            body: {
                ok: false,
                reason: 'conflict',
                error: 'This time slot is already taken.',
                holder: { slotId: eligibility.holder.slotId, occupied: true }
            }
        };
    }
    if (eligibility.studentConflict != null) {
        return {
            status: 409,
            body: {
                ok: false,
                reason: 'student_conflict',
                error: 'You already have a pending or confirmed consultation during this time.'
            }
        };
    }
    return null;
}

function resolveBookingRejection(eligibility, fields, selectedSection) {
    if (!eligibility.slotOpen) {
        return {
            status: 409,
            body: { ok: false, reason: 'closed', error: 'This consultation time slot is no longer available.' }
        };
    }
    const typeRejection = resolveTypeEligibilityRejection(eligibility, fields, selectedSection);
    if (typeRejection) {
        return typeRejection;
    }
    return resolveConflictRejection(eligibility);
}

function buildAppointmentInsertPayload(studentId, fields, selectedSection) {
    let subject = fields.subject;
    const payload = {
        studentId: studentId,
        slotId: fields.slotId,
        status: appointmentPolicy.PENDING,
        consultationType: fields.consultationType,
        subject: subject,
        topic: fields.topic,
        description: fields.description,
        autoDeclined: false
    };
    if (selectedSection) {
        payload.courseSectionId = selectedSection.id;
        payload.subject = selectedSection.courseCode;
    }
    return payload;
}

async function submitBookingUnderLock(req, res, studentId, expectedFacultyId) {
    try {
        await declineExpiredAppointments(new Date());
        const fields = parseAppointmentBody(req.body);

        const student = await db.findOne(Student, { id: studentId }, 'id enrolledTerm enrolledSectionIds');
        if (student == null) {
            return res.status(404).send({ ok: false, error: 'Student account not found.' });
        }
        const slot = await db.findOne(Slot, { id: fields.slotId });
        if (slot == null || slot.facultyId !== expectedFacultyId) {
            return res.status(409).send({ ok: false, reason: 'closed', error: 'This consultation time slot is no longer available.' });
        }

        const context = await loadBookingContext(studentId, student, slot);
        const eligibility = evaluateBookingEligibility({
            student: student,
            slot: slot,
            faculty: context.faculty,
            allSections: context.allSections,
            activeAppointments: context.activeAppointments,
            now: new Date()
        });
        const selectedSection = findMatchingEligibleSection(eligibility, fields);
        const rejection = resolveBookingRejection(eligibility, fields, selectedSection);
        if (rejection) {
            return res.status(rejection.status).send(rejection.body);
        }

        const created = await insertAppointmentWithRetry(
            buildAppointmentInsertPayload(studentId, fields, selectedSection)
        );
        if (created != null) {
            return res.send({ ok: true, id: created.id, appointment: withoutMongoMetadata(created) });
        }
        return res.status(500).send({ ok: false, reason: 'error', error: 'Unable to submit consultation request.' });
    } catch (err) {
        if (isDuplicateKey(err, 'slotId')) {
            return res.status(409).send({ ok: false, reason: 'conflict', error: 'This time slot is already taken.' });
        }
        return httpErrors.respondError(res, err, 'Unable to submit consultation request.');
    }
}

async function createStudentAppointment(req, res) {
    const fields = parseAppointmentBody(req.body);
    const studentId = req.actor.id;
    try {
        // Resolve lock keys before entering the queue, then re-read both records inside it.
        const initialStudent = await db.findOne(Student, { id: studentId }, 'id');
        if (initialStudent == null) {
            return res.status(404).send({ ok: false, error: 'Student account not found.' });
        }
        const initialSlot = await db.findOne(Slot, { id: fields.slotId }, 'id facultyId');
        if (initialSlot == null || !initialSlot.facultyId) {
            return res.status(409).send({ ok: false, reason: 'closed', error: 'This consultation time slot is no longer available.' });
        }

        return await serializeSlotWrite([
            'faculty:' + initialSlot.facultyId,
            'student:' + studentId
        ], function () {
            return submitBookingUnderLock(req, res, studentId, initialSlot.facultyId);
        });
    } catch (err) {
        return httpErrors.respondError(res, err, 'Unable to submit consultation request.');
    }
}

async function loadSlotsForWorkspace(eligibleFacultyIds, mySlotIds) {
    if (eligibleFacultyIds.length && mySlotIds.length) {
        return await db.findMany(Slot, {
            $or: [
                { facultyId: { $in: eligibleFacultyIds } },
                { id: { $in: mySlotIds } }
            ]
        }, '-_id -__v', { lean: true });
    }
    if (eligibleFacultyIds.length) {
        return await db.findMany(Slot, { facultyId: { $in: eligibleFacultyIds } }, '-_id -__v', { lean: true });
    }
    if (mySlotIds.length) {
        return await db.findMany(Slot, { id: { $in: mySlotIds } }, '-_id -__v', { lean: true });
    }
    return [];
}

function collectWorkspaceFacultyIds(allowedFacultyIds, optInFaculty, slots) {
    const idSet = new Set(allowedFacultyIds);
    optInFaculty.forEach(function (item) {
        idSet.add(item.id);
    });
    slots.forEach(function (slot) {
        if (slot.facultyId) {
            idSet.add(slot.facultyId);
        }
    });
    return Array.from(idSet);
}

function buildTopicUpdate(body, appointment) {
    let subject = trimField(body.subject);
    const topic = trimField(body.topic);
    if (!topic) {
        return { error: 'A topic is required.' };
    }
    if (appointment.consultationType === 'course-specific') {
        subject = appointment.subject;
    } else if (!subject) {
        return { error: 'A subject is required.' };
    }
    return {
        fields: {
            subject: subject,
            topic: topic,
            description: trimField(body.description)
        }
    };
}

function buildEmptySlotCheckResponse() {
    return {
        available: false,
        slot: null,
        holder: null,
        studentConflict: false,
        isTermFaculty: false,
        classConflict: null,
        consultationTypes: [],
        eligibleCourseSections: []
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
    getStudentWorkspace: validation.withValidation([
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            const studentId = req.actor.id;
            const student = await db.findOne(Student, { id: studentId }, 'id role name email pronouns avatar program yearLevel enrolledTerm enrolledSectionIds -_id');
            if (student == null) {
                return res.status(404).send({ ok: false, error: 'Student account not found.' });
            }

            const [courseSections, myAppointments, optInFaculty] = await Promise.all([
                db.findMany(CourseSection, {}, '-_id -__v'),
                findStudentAppointments({ studentId: studentId }),
                db.findMany(Faculty, { offersGeneralConsultations: true }, 'id', { lean: true })
            ]);

            const enrolled = enrollment.getEnrolledSections(student, courseSections);
            const allowedFacultyIds = enrollment.getAllowedFacultyIds(enrolled);
            const eligibleFacultyIds = Array.from(new Set(allowedFacultyIds.concat(optInFaculty.map(function (item) { return item.id; }))));
            const mySlotIds = Array.from(new Set(myAppointments.map(function (a) { return a.slotId; }).filter(Boolean)));
            const slots = await loadSlotsForWorkspace(eligibleFacultyIds, mySlotIds);
            const slotIds = slots.map(function (s) { return s.id; });

            let activeSlotAppointments = [];
            if (slotIds.length) {
                activeSlotAppointments = await findAppointments({
                    slotId: { $in: slotIds },
                    status: { $in: appointmentPolicy.ACTIVE.slice() }
                }, null, slots);
            }
            const occupiedSlots = activeSlotAppointments.filter(function (appointment) {
                return appointmentPolicy.ACTIVE.includes(appointment.status);
            }).map(function (appointment) {
                return { slotId: appointment.slotId, occupied: true };
            });

            const facultyIds = collectWorkspaceFacultyIds(allowedFacultyIds, optInFaculty, slots);
            let facultyDocs = [];
            if (facultyIds.length) {
                facultyDocs = await db.findMany(Faculty, { id: { $in: facultyIds } }, projections.PUBLIC_FACULTY_PROJECTION, { lean: true });
            }
            const faculty = enrollment.attachFacultyTeachingFields(facultyDocs, courseSections);

            return res.send({
                ok: true,
                student: student,
                faculty: faculty,
                slots: redactOnlineLocations(slots),
                appointments: myAppointments.slice(),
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
            const query = { studentId: req.actor.id };
            const appointments = await findStudentAppointments(query, req.query.status);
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
            const studentId = req.actor.id;
            const requestedTerm = trimField(req.query.term);
            const student = await db.findOne(Student, { id: studentId }, 'id enrolledTerm enrolledSectionIds -_id');
            if (!student) {
                return res.status(404).send({ ok: false, error: 'Student account not found.' });
            }
            const term = requestedTerm || student.enrolledTerm || classPolicy.CURRENT_TERM;
            let sectionQuery = {};
            if (term) {
                sectionQuery = { term: term };
            }
            const allSections = await db.findMany(CourseSection, sectionQuery, '-_id -__v');

            let enrolledSectionIds = [];
            if (Array.isArray(student.enrolledSectionIds)) {
                enrolledSectionIds = student.enrolledSectionIds;
            }
            return res.send({
                ok: true,
                term: term,
                enrolledSectionIds: enrolledSectionIds,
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
            const slotId = trimField(req.query.slotId);
            const studentId = req.actor.id;

            const slot = await db.findOne(Slot, { id: slotId }, '-_id -__v', { lean: true });
            if (slot == null) {
                return res.send(buildEmptySlotCheckResponse());
            }

            const student = await db.findOne(Student, { id: studentId }, 'id enrolledTerm enrolledSectionIds -_id', { lean: true });
            const context = await loadBookingContext(studentId, student, slot);
            const eligibility = evaluateBookingEligibility({
                student: student,
                slot: slot,
                faculty: context.faculty,
                allSections: context.allSections,
                activeAppointments: context.activeAppointments,
                now: new Date()
            });

            let holder = null;
            if (eligibility.holder) {
                holder = { slotId: eligibility.holder.slotId, occupied: true };
            }
            return res.send({
                available: eligibility.available,
                slot: redactSlotLocation(slot),
                holder: holder,
                studentConflict: Boolean(eligibility.studentConflict),
                isTermFaculty: eligibility.isTermFaculty,
                classConflict: eligibility.classConflict,
                consultationTypes: eligibility.consultationTypes,
                eligibleCourseSections: eligibility.eligibleCourseSections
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
            buildUpdate: buildTopicUpdate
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
        return cancelStudentAppointment(req, res, {
            unavailableError: 'Appointments can only be cancelled before they start.',
            serverError: 'Unable to cancel appointment.',
            buildUpdate: function () {
                return {
                    fields: { status: appointmentPolicy.CANCELLED }
                };
            }
        });
    })

};

module.exports = studentController;