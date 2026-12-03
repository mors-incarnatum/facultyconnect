// import module `database` from `../config/db.js`
const db = require('../config/db.js');

// import Faculty, Student, Slot, Appointment, and Schedule Mongoose models from `../models/`
const Faculty = require('../models/FacultyModel.js');

const Student = require('../models/StudentModel.js');

const Slot = require('../models/SlotModel.js');

const CourseSection = require('../models/CourseSectionModel.js');

const Appointment = require('../models/AppointmentModel.js');
const {
    declineExpiredAppointments,
    findAppointments,
    findFacultyAppointment
} = require('../services/appointmentService.js');

const Schedule = require('../models/ScheduleModel.js');
const schedulePublication = require('../services/schedulePublicationService.js');
const projections = require('../utils/projections.js');

const clock = require('../utils/clock.js');
const enrollment = require('../utils/enrollment.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');

const presentation = require('../utils/presentation.js');
const appointmentPolicy = require('../../shared/appointmentPolicy.mjs');
const serializeSlotWrite = require('../utils/serializeSlotWrite.js');
const { weeklySlotId, isWeeklySlotId } = require('../utils/slotOccurrence.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');
const { isDuplicateKey } = require('../utils/mongoErrors.js');

// maximum retry attempts when a generated slot ID collides concurrently
const MAX_ID_RETRIES = 3;

/*
    runs faculty slot and schedule writes under one faculty-scoped process lock
*/
function serializeFacultyWrite(handler) {
    return function (req, res, next) {
        return serializeSlotWrite(['faculty:' + req.actor.id], function () {
            return handler(req, res, next);
        }).catch(next);
    };
}

/*
    also coordinates a status transition with bookings by the appointment's student
*/
function serializeConsultationWrite(handler) {
    return async function (req, res) {
        try {
            var related = await findFacultyAppointment(req.params.id, req.actor.id);
            if (related == null) {
                return res.status(404).send({ ok: false, error: 'Consultation not found.' });
            }
            var studentId = related.appointment.studentId;
            var keys = ['faculty:' + req.actor.id, 'student:' + studentId];
            return await serializeSlotWrite(keys, function () {
                return handler(req, res, studentId);
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to update consultation status.');
        }
    };
}

/*
    finds a slot in an array by its `id` field
*/
function findSlotById(slots, id) {
    for (var i = 0; i < slots.length; i++) {
        if (slots[i].id === id) {
            return slots[i];
        }
    }
    return null;
}

function trimmedString(value) {
    if (typeof value === 'string') {
        return value.trim();
    }
    return '';
}

function withoutMongoMetadata(record) {
    if (record == null) {
        return record;
    }
    var result;
    if (record.toObject) {
        result = record.toObject();
    } else {
        result = Object.assign({}, record);
    }
    delete result._id;
    delete result.__v;
    delete result.publication;
    return result;
}

/*
    returns a context-specific error message when a faculty status transition is disallowed
*/
function getStatusTransitionError(appointment, targetStatus) {
    if (targetStatus === appointmentPolicy.COMPLETED) {
        return 'Status change unavailable. Only confirmed consultations that have ended can be completed.';
    }
    if (targetStatus === appointmentPolicy.CANCELLED) {
        if (appointment.status === appointmentPolicy.CONFIRMED) {
            return 'Confirmed consultations can only be cancelled before they start.';
        }
        return 'Only confirmed consultations can be cancelled before they start.';
    }
    if (targetStatus === appointmentPolicy.CONFIRMED || targetStatus === appointmentPolicy.DECLINED) {
        return `Only pending requests that are at least ${appointmentPolicy.AUTO_DECLINE_HOURS} hours before the consultation can be accepted or declined.`;
    }
    return 'Status change unavailable for this consultation.';
}

/*
    verifies that slot `id` belongs to `facultyId` and has no active holder or appointment history
    persists expired pending request declines before checking references
*/
async function checkSlotEditable(id, facultyId, facultySlots, now) {
    var existing = findSlotById(facultySlots, id);
    if (existing == null || existing.facultyId !== facultyId) {
        return { notFound: true };
    }

    await declineExpiredAppointments();
    var slotAppointments = await db.findMany(Appointment, { slotId: id });
    if (presentation.hasActiveHolder(slotAppointments, existing, now)) {
        return { error: 'Reserved slots cannot be edited.' };
    }
    if (slotAppointments.length > 0) {
        return { error: 'This slot has appointment history. Create a new slot instead.' };
    }
    return { existing: existing };
}

/*
    extracts and normalizes manual slot fields from `req.body`
*/
function buildSlotCandidate(body, facultyId, existing) {
    var mode = body.mode || 'in-person';
    var rawCampus = trimmedString(body.campus);
    var campus = '';
    if (mode !== 'online') {
        campus = rawCampus || (existing && existing.campus) || 'Manila';
    }
    return {
        facultyId: facultyId,
        date: trimmedString(body.date),
        start: trimmedString(body.start),
        end: trimmedString(body.end),
        mode: mode,
        location: trimmedString(body.location),
        campus: campus,
        source: 'manual'
    };
}

function isOverlappingSlotKeyError(err) {
    if (!err || err.code !== 11000) {
        return false;
    }
    if (!err.keyPattern) {
        return false;
    }
    if (!err.keyPattern.facultyId || !err.keyPattern.date) {
        return false;
    }
    return Boolean(err.keyPattern.start && err.keyPattern.end);
}

/*
    inserts a new slot document and retries on duplicate generated `id` collisions
*/
async function insertSlotWithRetry(candidate) {
    for (var attempt = 0; attempt < MAX_ID_RETRIES; attempt++) {
        var allSlotIds = await db.findMany(Slot, {}, 'id');
        var slotId = presentation.createSlotIdGenerator(allSlotIds)();
        try {
            var created = await db.insertOne(Slot, Object.assign({ id: slotId }, candidate));
            return { ok: true, id: slotId, slot: withoutMongoMetadata(created) };
        } catch (err) {
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) {
                continue;
            }
            if (isOverlappingSlotKeyError(err)) {
                return { ok: false, error: 'This time overlaps an existing slot.' };
            }
            throw err;
        }
    }
    return { ok: false, error: 'Unable to save consultation slot.' };
}

/*
    returns true if any editable slot attribute differs between `existing` and `desired`
*/
/*
    defines an object which contains functions executed as callback
    of each route for faculty consultations, slot management, and weekly schedule publishing
*/
const facultyController = {

    /*
        executed when client requests `GET /api/faculty/workspace`
        loads live MongoDB data scoped to the signed-in faculty member's profile, slots, schedule, consultations, and students
    */
    getFacultyWorkspace: validation.withValidation([
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            var facultyId = req.actor.id;

            var faculty = await db.findOne(Faculty, { id: facultyId }, projections.USER_SUMMARY_PROJECTION);
            if (faculty == null) {
                return res.status(404).send({ ok: false, error: 'Faculty account not found.' });
            }

            var results = await Promise.all([
                db.findMany(Slot, { facultyId: facultyId }, '-_id -__v'),
                db.findOne(Schedule, { facultyId: facultyId }, '-_id -__v -publication'),
                db.findMany(CourseSection, { facultyId: facultyId, term: classPolicy.CURRENT_TERM }, '-_id -__v')
            ]);
            var slots = results[0];
            var scheduleDoc = results[1];
            var courseSections = results[2];

            var slotIds = slots.map(function (s) { return s.id; });
            var appointments = [];
            if (slotIds.length) {
                appointments = await findAppointments({ slotId: { $in: slotIds } }, null, slots);
            }

            var studentIdSet = {};
            for (var i = 0; i < appointments.length; i++) {
                if (appointments[i].studentId) {
                    studentIdSet[appointments[i].studentId] = true;
                }
            }
            var studentIds = Object.keys(studentIdSet);
            var students = [];
            if (studentIds.length) {
                students = await db.findMany(Student, { id: { $in: studentIds } }, projections.STUDENT_SUMMARY_PROJECTION);
            }

            var schedule = null;
            if (scheduleDoc) {
                schedule = {
                    weekly: scheduleDoc.weekly,
                    exceptions: scheduleDoc.exceptions || [],
                    location: scheduleDoc.location,
                    campus: scheduleDoc.campus || 'Manila',
                    weeks: scheduleDoc.weeks || 4
                };
            }

            return res.send({
                ok: true,
                faculty: faculty,
                students: students,
                slots: slots,
                appointments: appointments,
                schedule: schedule,
                courseSections: courseSections
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load faculty workspace.');
        }
    }),

    /*
        executed when client requests `GET /api/faculty/consultations`
        loads the current faculty member's consultations with optional status filtering
    */
    getFacultyConsultations: validation.withValidation([
        validation.validateQuery(['status'], [], { status: 20 }, validation.statusQueryCheck)
    ], async function (req, res) {
        try {
            var facultyId = req.actor.id;

            var status = trimmedString(req.query.status);
            var slots = await db.findMany(Slot, { facultyId: facultyId }, 'id');
            var slotIds = slots.map(function (s) {
                return s.id;
            });

            if (slotIds.length === 0) {
                return res.send([]);
            }

            var query = { slotId: { $in: slotIds } };
            var appointments = await findAppointments(query, status);
            return res.send(appointments);
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to retrieve consultations.');
        }
    }),

    /*
        executed when client requests `GET /api/faculty/consultations/:id`
        retrieves a single appointment document by its `req.params.id`
    */
    getConsultationDetails: validation.withValidation([
        validation.validateIdParam,
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            var related = await findFacultyAppointment(req.params.id, req.actor.id);
            var effective = [];
            if (related) {
                effective = await findAppointments({ id: req.params.id, slotId: related.slot.id }, null, [related.slot]);
            }
            var result = null;
            if (effective.length) {
                result = effective[0];
            }
            if (result != null) {
                return res.send({ ok: true, appointment: result });
            }
            return res.status(404).send({
                ok: false,
                error: 'Consultation not found.'
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load consultation details.');
        }
    }),

    /*
        executed when client submits `POST /api/faculty/consultations/:id/status`
        verifies slot ownership, enforces allowed status transitions, and updates the appointment in MongoDB
    */
    postUpdateConsultationStatus: validation.withValidation([
        validation.validateIdParam,
        validation.validateBody(['status'], ['status'], { status: 20 }, validation.statusCheck)
    ], serializeConsultationWrite(async function (req, res, lockedStudentId) {
        try {
            var query = { id: req.params.id };
            var body = req.body || {};
            var status = trimmedString(body.status);

            var related = await findFacultyAppointment(query.id, req.actor.id);
            if (related == null) {
                return res.status(404).send({ ok: false, error: 'Consultation not found.' });
            }

            var appointment = related.appointment;
            var slot = related.slot;
            if (appointment.studentId !== lockedStudentId) {
                return res.status(409).send({ ok: false, error: 'The consultation has changed. Refresh your consultations.' });
            }

            var now = new Date();
            var allowed = presentation.facultyTransitions(appointment, slot, now);

            if (allowed.indexOf(status) === -1) {
                if (appointment.autoDeclined || presentation.shouldAutoDecline(appointment, slot, now)) {
                    if (appointment.status === appointmentPolicy.PENDING) {
                        await db.updateOne(Appointment, { ...query, status: appointmentPolicy.PENDING }, {
                            $set: { status: appointmentPolicy.DECLINED, autoDeclined: true }
                        });
                    }
                    return res.status(409).send({
                        ok: false,
                        error: `This request was automatically declined because it was not accepted ${appointmentPolicy.AUTO_DECLINE_HOURS} hours before the consultation.`
                    });
                }
                return res.status(409).send({
                    ok: false,
                    error: getStatusTransitionError(appointment, status)
                });
            }

            // guard against concurrent transitions by matching the previous status
            var write = await db.updateOne(Appointment, { ...query, status: appointment.status }, { $set: { status: status } });
            if (!write.matchedCount) {
                return res.status(409).send({ ok: false, error: 'The consultation status has changed. Refresh your consultations.' });
            }
            var updated = await db.findOne(Appointment, query, '-_id -__v');
            return res.send({ ok: true, appointment: updated });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to update consultation status.');
        }
    })),

    /*
        executed when client requests `GET /api/faculty/availability`
        retrieves the current faculty member's weekly schedule and published slots
    */
    getFacultyAvailability: validation.withValidation([
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            var facultyId = req.actor.id;

            var results = await Promise.all([
                db.findOne(Schedule, { facultyId: facultyId }, '-_id -__v -publication'),
                db.findMany(Slot, { facultyId: facultyId }, '-_id -__v')
            ]);

            return res.send({
                ok: true,
                schedule: results[0],
                slots: results[1]
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load faculty availability.');
        }
    }),

    /*
        executed when client submits `POST /api/faculty/slots` or `POST /api/faculty/slots/:id`
        validates faculty identity, slot fields, and editability before creating or updating a slot
    */
    postSaveSlot: validation.withValidation(function (req) {
        var checks = [
            validation.validateBody(
                ['date', 'start', 'end', 'mode', 'location', 'campus'],
                ['date', 'start', 'end', 'mode', 'location'],
                { date: 10, start: 5, end: 5, mode: 20, location: 120, campus: 20 },
                validation.slotCheck
            )
        ];
        if (req.params && req.params.id) {
            checks.unshift(validation.validateIdParam);
        }
        return checks;
    }, serializeFacultyWrite(async function (req, res) {
        try {
            var id = req.params.id;
            var body = req.body || {};
            var facultyId = req.actor.id;

            // verify that the referenced faculty account exists in MongoDB
            var faculty = await db.findOne(Faculty, { id: facultyId }, 'id');
            if (faculty == null) {
                return res.status(404).send({ ok: false, error: 'Faculty account not found.' });
            }

            var facultySlots = await db.findMany(Slot, { facultyId: facultyId });
            var now = new Date();
            var existing = null;

            if (id) {
                var check = await checkSlotEditable(id, facultyId, facultySlots, now);
                if (check.notFound) {
                    return res.status(404).send({ ok: false, error: 'Slot not found.' });
                }
                if (check.error) {
                    return res.status(409).send({ ok: false, error: check.error });
                }
                existing = check.existing;
            }

            var candidate = buildSlotCandidate(body, facultyId, existing);
            var error = presentation.validateSlot(candidate, facultySlots, id);
            if (!error && !clock.isFutureSlot(candidate, now)) {
                error = 'Choose a future date and start time.';
            }
            if (error) {
                var statusCode = 400;
                if (error === 'This time overlaps an existing slot.') {
                    statusCode = 409;
                }
                return res.status(statusCode).send({ ok: false, error: error });
            }
            if (!id && !presentation.isRequestOpen(candidate, now)) {
                var cutoffError = 'Choose a start time more than ' + appointmentPolicy.AUTO_DECLINE_HOURS + ' hours away.';
                return res.status(400).send({ ok: false, error: cutoffError, fieldErrors: { start: cutoffError } });
            }

            var facultySections = await db.findMany(
                CourseSection,
                { facultyId: facultyId, term: classPolicy.CURRENT_TERM },
                '-_id -__v',
                { lean: true }
            );
            var classConflict = enrollment.findClassScheduleConflict(candidate, facultySections);
            if (classConflict) {
                return res.status(409).send({
                    ok: false,
                    error: 'This consultation slot overlaps with your ' + classConflict.courseCode + ' (' + classConflict.section + ') class schedule.'
                });
            }

            if (id) {
                var savedId = id;
                if (existing.source === 'weekly' && !isWeeklySlotId(id)) {
                    savedId = weeklySlotId(existing);
                }
                var write = await db.updateOne(Slot, {
                    id: id,
                    facultyId: facultyId,
                    date: existing.date,
                    start: existing.start,
                    end: existing.end,
                    source: existing.source
                }, { $set: Object.assign({ id: savedId }, candidate) });
                if (!write.matchedCount) {
                    return res.status(409).send({ ok: false, error: 'The slot changed. Refresh availability and retry.' });
                }
                var updatedSlot = await db.findOne(Slot, { id: savedId, facultyId: facultyId }, '-_id -__v');
                return res.send({ ok: true, id: savedId, slot: updatedSlot });
            }

            var created = await insertSlotWithRetry(candidate);
            if (created.ok) {
                return res.send(created);
            }
            return res.status(409).send(created);
        } catch (err) {
            if (err.code === 11000) {
                return res.status(409).send({ ok: false, error: 'The slot changed. Refresh availability and retry.' });
            }
            return httpErrors.respondError(res, err, 'Unable to save consultation slot.');
        }
    })),

    /*
        executed when client submits `POST /api/faculty/slots/:id/remove`
        checks for expired requests and deletes an owned, unreferenced slot
    */
    postRemoveSlot: validation.withValidation([
        validation.validateIdParam,
        validation.validateBody([], [], {})
    ], serializeFacultyWrite(async function (req, res) {
        try {
            var id = req.params.id;
            var facultyId = req.actor.id;
            var slot = await db.findOne(Slot, { id: id });

            if (slot == null || slot.facultyId !== facultyId) {
                return res.status(404).send({ ok: false, error: 'Slot not found.' });
            }

            await declineExpiredAppointments();
            var appointments = await db.findMany(Appointment, { slotId: id });
            var now = new Date();
            if (presentation.hasActiveHolder(appointments, slot, now)) {
                return res.status(409).send({ ok: false, error: 'Reserved slots cannot be removed.' });
            }
            if (appointments.length > 0) {
                return res.status(409).send({ ok: false, error: 'This slot has appointment history and must be retained.' });
            }

            var removal = await db.deleteOne(Slot, { id: id, facultyId: facultyId });
            if (!removal.deletedCount) {
                return res.status(409).send({ ok: false, error: 'The slot changed. Refresh availability and retry.' });
            }
            return res.send({ ok: true, slot: withoutMongoMetadata(slot) });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to remove consultation slot.');
        }
    })),

    /*
        executed when client submits `POST /api/faculty/schedule`
        validates faculty identity, publishes weekly consultation slots, and persists the `Schedule` document
    */
    postSaveSchedule: validation.withValidation([
        validation.validateBody(['schedule'], ['schedule'], { schedule: 'object' }, validation.scheduleBodyCheck)
    ], serializeFacultyWrite(async function (req, res) {
        try {
            var body = req.body || {};
            var result = await schedulePublication.publishFacultySchedule(req.actor.id, body.schedule);
            return res.status(result.status).send(result.data);
        } catch (err) {
            if (err.code === 11000) {
                return res.status(409).send({ ok: false, error: 'The slots changed. Refresh availability and retry.' });
            }
            return httpErrors.respondError(res, err, 'Unable to publish weekly schedule.');
        }
    }))

};

/*
    exports the object `facultyController` (defined above)
    when another script imports from this file
*/
module.exports = facultyController;
