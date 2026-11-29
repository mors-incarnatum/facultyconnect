// import module `database` from `../models/db.js`
const db = require('../models/db.js');

// import Faculty, Student, Slot, Appointment, and Schedule Mongoose models from `../models/`
const Faculty = require('../models/FacultyModel.js');

const Student = require('../models/StudentModel.js');

const Slot = require('../models/SlotModel.js');

const Appointment = require('../models/AppointmentModel.js');
const { declineExpiredAppointments, findAppointments } = require('../models/appointmentExpiry.js');

const Schedule = require('../models/ScheduleModel.js');
const constants = require('../models/constants.js');

const format = require('../utils/format.js');

const clock = require('../utils/clock.js');

const presentation = require('../utils/presentation.js');
const serializeSlotWrite = require('../utils/serializeSlotWrite.js');

// maximum retry attempts when a generated slot ID collides concurrently
const MAX_ID_RETRIES = 3;

/*
    checks whether a MongoDB error is a single-field duplicate-key error (code 11000)
*/
function isDuplicateKey(err, field) {
    if (!err || err.code !== 11000) {
        return false;
    }
    if (err.keyPattern) {
        return Object.keys(err.keyPattern).length === 1 && Boolean(err.keyPattern[field]);
    }
    return typeof err.message === 'string' && err.message.indexOf('index: ' + field + '_1 ') !== -1;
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

/*
    returns a context-specific error message when a faculty status transition is disallowed
*/
function getStatusTransitionError(appointment, targetStatus) {
    if (targetStatus === 'completed') {
        return 'Status change unavailable. Only confirmed consultations that have ended can be completed.';
    }
    if (targetStatus === 'cancelled') {
        return appointment.status === 'confirmed'
            ? 'Confirmed consultations can only be cancelled before they start.'
            : 'Only confirmed consultations can be cancelled before they start.';
    }
    if (targetStatus === 'confirmed' || targetStatus === 'declined') {
        return 'Only pending requests that are at least 24 hours before the consultation can be accepted or declined.';
    }
    return 'Status change unavailable for this consultation.';
}

/*
    verifies that slot `id` belongs to `facultyId` and has no active holder or appointment history
    persists auto-decline on expired pending appointments before checking references
*/
async function checkSlotEditable(id, facultyId, facultySlots, now) {
    var existing = findSlotById(facultySlots, id);
    if (existing == null || existing.facultyId !== facultyId) {
        return { error: 'Reserved slots cannot be edited.' };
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
    var rawCampus = typeof body.campus === 'string' ? body.campus.trim() : '';
    var campus = mode === 'online'
        ? ''
        : (rawCampus || (existing && existing.campus) || 'Manila');
    return {
        facultyId: facultyId,
        date: typeof body.date === 'string' ? body.date.trim() : '',
        start: typeof body.start === 'string' ? body.start.trim() : '',
        end: typeof body.end === 'string' ? body.end.trim() : '',
        mode: mode,
        location: typeof body.location === 'string' ? body.location.trim() : '',
        campus: campus,
        source: body.source || (existing != null && existing.source) || 'manual'
    };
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
            return { ok: true, id: slotId, slot: created };
        } catch (err) {
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) {
                continue;
            }
            if (err.code === 11000 && err.keyPattern && err.keyPattern.facultyId && err.keyPattern.date && err.keyPattern.start && err.keyPattern.end) {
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
function slotChanged(existing, desired) {
    return existing.date !== desired.date
        || existing.start !== desired.start
        || existing.end !== desired.end
        || existing.mode !== desired.mode
        || existing.location !== desired.location
        || (existing.campus || '') !== (desired.campus || '')
        || existing.source !== desired.source;
}

/*
    builds a lookup map of `slotId -> true` for all referenced appointments
*/
function buildReferencedMap(appointments) {
    var referenced = {};
    for (var i = 0; i < appointments.length; i++) {
        referenced[appointments[i].slotId] = true;
    }
    return referenced;
}

/*
    inserts newly generated schedule slots one at a time while recording undo entries for rollback
*/
async function insertNewSlotsWithRetry(newSlots, undo) {
    // Insert individually so a duplicate ID cannot cause a partially inserted
    // ordered batch to be retried with a second copy of its successful prefix.
    for (var i = 0; i < newSlots.length; i++) {
        var slot = newSlots[i];
        for (var attempt = 0; attempt < MAX_ID_RETRIES; attempt++) {
            try {
                await db.insertOne(Slot, slot);
                undo.push({ type: 'insert', id: slot.id, facultyId: slot.facultyId });
                break;
            } catch (err) {
                if (!isDuplicateKey(err, 'id')) {
                    // A prior attempt may already have created this exact slot.
                    var existing = await db.findOne(Slot, { facultyId: slot.facultyId, date: slot.date, start: slot.start, end: slot.end });
                    if (err.code === 11000 && existing && !slotChanged(existing, slot)) {
                        break;
                    }
                    throw err;
                }
                if (attempt + 1 >= MAX_ID_RETRIES) throw err;
                var allSlotIds = await db.findMany(Slot, {}, 'id');
                slot = Object.assign({}, slot, { id: presentation.createSlotIdGenerator(allSlotIds)() });
            }
        }
    }
}

function slotKey(slot) {
    return slot.date + '|' + slot.start + '|' + slot.end;
}

/*
    reuses existing slot IDs for matching date/time windows so unreferenced slots update cleanly
*/
function reconcileSlotIds(existingSlots, desiredSlots) {
    var existingById = {};
    var initialDesiredIds = {};
    for (var i = 0; i < existingSlots.length; i++) {
        existingById[existingSlots[i].id] = existingSlots[i];
    }
    for (var j = 0; j < desiredSlots.length; j++) {
        initialDesiredIds[desiredSlots[j].id] = true;
    }

    var reusableByKey = {};
    for (var k = 0; k < existingSlots.length; k++) {
        var oldSlot = existingSlots[k];
        if (!initialDesiredIds[oldSlot.id]) {
            reusableByKey[slotKey(oldSlot)] = oldSlot;
        }
    }

    return desiredSlots.map(function (slot) {
        if (existingById[slot.id]) {
            return slot;
        }
        var key = slotKey(slot);
        var match = reusableByKey[key];
        if (!match) {
            return slot;
        }
        delete reusableByKey[key];
        return Object.assign({}, slot, { id: match.id });
    });
}

/*
    applies inserts, updates, and safe unreferenced deletions to align `Slot` records with the published schedule
*/
async function syncFacultySlots(facultyId, existingSlots, desiredSlots, appointments, undo) {
    var referenced = buildReferencedMap(appointments);
    var reconciledDesired = reconcileSlotIds(existingSlots, desiredSlots);
    var existingById = {};
    var desiredById = {};

    for (var i = 0; i < existingSlots.length; i++) {
        existingById[existingSlots[i].id] = existingSlots[i];
    }
    for (var j = 0; j < reconciledDesired.length; j++) {
        desiredById[reconciledDesired[j].id] = reconciledDesired[j];
    }

    var staleIds = [];
    for (var k = 0; k < existingSlots.length; k++) {
        var oldSlot = existingSlots[k];
        if (!desiredById[oldSlot.id] && !referenced[oldSlot.id]) {
            staleIds.push(oldSlot.id);
        }
    }

    var changedSlots = [];
    var newSlots = [];
    for (var m = 0; m < reconciledDesired.length; m++) {
        var nextSlot = reconciledDesired[m];
        var current = existingById[nextSlot.id];
        if (!current) {
            newSlots.push(nextSlot);
        } else if (!referenced[current.id] && slotChanged(current, nextSlot)) {
            changedSlots.push(nextSlot);
        }
    }

    await insertNewSlotsWithRetry(newSlots, undo);

    for (var u = 0; u < changedSlots.length; u++) {
        var changed = changedSlots[u];
        undo.push({ type: 'update', slot: existingById[changed.id].toObject() });
        await db.updateOne(Slot, { id: changed.id, facultyId: facultyId }, { $set: changed });
    }

    if (staleIds.length > 0) {
        // Recheck references immediately before removing old slots.
        var latestAppointments = await db.findMany(Appointment, { slotId: { $in: staleIds } });
        var latestReferences = buildReferencedMap(latestAppointments);
        var removableIds = staleIds.filter(function (id) { return !latestReferences[id]; });
        if (removableIds.length) {
            for (var d = 0; d < removableIds.length; d++) {
                undo.push({ type: 'delete', slot: existingById[removableIds[d]].toObject() });
                await db.deleteOne(Slot, { facultyId: facultyId, id: removableIds[d] });
            }
        }
    }
}

/*
    reverts slot writes in reverse order if schedule publication fails partway through
*/
async function rollbackScheduleSlots(undo) {
    var errors = [];
    for (var i = undo.length - 1; i >= 0; i--) {
        var entry = undo[i];
        try {
            if (entry.type === 'insert') {
                await db.deleteOne(Slot, { id: entry.id, facultyId: entry.facultyId });
            } else if (entry.type === 'update') {
                var fields = Object.assign({}, entry.slot);
                delete fields._id;
                delete fields.__v;
                await db.updateOne(Slot, { id: fields.id, facultyId: fields.facultyId }, { $set: fields });
            } else {
                // An attempted delete may have failed before changing the database.
                var current = await db.findOne(Slot, { id: entry.slot.id });
                if (!current) await db.insertOne(Slot, entry.slot);
            }
        } catch (err) {
            errors.push(err);
            console.error('Schedule slot rollback failed:', err);
        }
    }
    return errors;
}

function normalizeExceptions(list) {
    if (!Array.isArray(list)) {
        return [];
    }
    return list.map(function (entry) {
        return presentation.normalizeExceptionRange(entry);
    });
}

function toFacultySlotRecords(slots, facultyId) {
    return slots
        .filter(function (s) {
            return s.facultyId === facultyId;
        })
        .map(function (s) {
            return {
                id: s.id,
                facultyId: s.facultyId,
                date: s.date,
                start: s.start,
                end: s.end,
                mode: s.mode,
                location: s.location,
                campus: s.campus || '',
                source: s.source || 'weekly'
            };
        });
}

/*
    upserts the `Schedule` document for `facultyId`
*/
async function persistScheduleDocument(facultyId, scheduleDoc) {
    var existingSchedule = await db.findOne(Schedule, { facultyId: facultyId });
    if (existingSchedule != null) {
        await db.updateOne(Schedule, { facultyId: facultyId }, { $set: scheduleDoc });
    } else {
        await db.insertOne(Schedule, scheduleDoc);
    }
}

/*
    defines an object which contains functions executed as callback
    of each route for faculty consultations, slot management, and weekly schedule publishing
*/
const facultyController = {

    /*
        executed when client requests `GET /api/faculty/workspace`
        loads live MongoDB data scoped to the signed-in faculty member's profile, slots, schedule, consultations, and students
    */
    getFacultyWorkspace: async function (req, res) {
        try {
            var facultyId = typeof req.query.facultyId === 'string' ? req.query.facultyId.trim() : '';
            if (!facultyId) {
                return res.status(400).send({ ok: false, error: 'Faculty ID is required.' });
            }

            var faculty = await db.findOne(Faculty, { id: facultyId }, constants.USER_SUMMARY_PROJECTION);
            if (faculty == null) {
                return res.status(404).send({ ok: false, error: 'Faculty account not found.' });
            }

            var results = await Promise.all([
                db.findMany(Slot, { facultyId: facultyId }, '-__v'),
                db.findOne(Schedule, { facultyId: facultyId }, '-__v')
            ]);
            var slots = results[0];
            var scheduleDoc = results[1];

            var slotIds = slots.map(function (s) { return s.id; });
            var appointments = slotIds.length
                ? await findAppointments({ slotId: { $in: slotIds } }, null, slots)
                : [];

            var studentIdSet = {};
            for (var i = 0; i < appointments.length; i++) {
                if (appointments[i].studentId) {
                    studentIdSet[appointments[i].studentId] = true;
                }
            }
            var studentIds = Object.keys(studentIdSet);
            var students = studentIds.length
                ? await db.findMany(Student, { id: { $in: studentIds } }, constants.STUDENT_SUMMARY_PROJECTION)
                : [];

            var schedule = scheduleDoc ? {
                weekly: scheduleDoc.weekly,
                exceptions: scheduleDoc.exceptions || [],
                location: scheduleDoc.location,
                campus: scheduleDoc.campus || 'Manila',
                weeks: scheduleDoc.weeks || 4
            } : null;

            return res.send({
                ok: true,
                faculty: faculty,
                students: students,
                slots: slots,
                appointments: appointments,
                schedule: schedule
            });
        } catch (err) {
            console.error('Error loading faculty workspace:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to load faculty workspace from the database.'
            });
        }
    },

    /*
        executed when client requests `GET /api/faculty/consultations`
        loads all consultations for `req.query.facultyId` with optional `req.query.status` filter
    */
    getFacultyConsultations: async function (req, res) {
        try {
            var facultyId = typeof req.query.facultyId === 'string' ? req.query.facultyId.trim() : '';
            if (!facultyId) {
                return res.status(400).send({ ok: false, error: 'Faculty ID is required.' });
            }

            var status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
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
            console.error('Error retrieving faculty consultations:', err);
            return res.status(500).send([]);
        }
    },

    /*
        executed when client requests `GET /api/faculty/consultations/:id`
        retrieves a single appointment document by its `req.params.id`
    */
    getConsultationDetails: async function (req, res) {
        try {
            var [result] = await findAppointments({ id: req.params.id });
            if (result != null) {
                return res.send({ ok: true, appointment: result });
            }
            return res.status(404).send({
                ok: false,
                error: 'Consultation not found.'
            });
        } catch (err) {
            console.error('Error loading consultation details:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to load consultation details.'
            });
        }
    },

    /*
        executed when client submits `POST /api/faculty/consultations/:id/status`
        verifies slot ownership, enforces allowed status transitions, and updates the appointment in MongoDB
    */
    postUpdateConsultationStatus: async function (req, res) {
        try {
            var query = { id: req.params.id };
            var body = req.body || {};
            var status = typeof body.status === 'string' ? body.status.trim() : '';

            var appointment = await db.findOne(Appointment, query);
            if (appointment == null) {
                return res.send({ ok: false, error: 'Consultation not found.' });
            }

            var slot = await db.findOne(Slot, { id: appointment.slotId });
            if (slot == null) {
                return res.send({ ok: false, error: 'Associated consultation slot was not found.' });
            }

            // verify that the requesting faculty member owns the slot for this consultation
            var facultyId = typeof body.facultyId === 'string' ? body.facultyId.trim() : '';
            if (!facultyId || slot.facultyId !== facultyId) {
                return res.send({ ok: false, error: 'You can only update consultations for your own slots.' });
            }

            var now = new Date();
            var allowed = presentation.facultyTransitions(appointment, slot, now);

            if (allowed.indexOf(status) === -1) {
                if (appointment.autoDeclined || presentation.shouldAutoDecline(appointment, slot, now)) {
                    if (appointment.status === 'pending') {
                        await db.updateOne(Appointment, { ...query, status: 'pending' }, {
                            $set: { status: 'declined', autoDeclined: true }
                        });
                    }
                    return res.send({
                        ok: false,
                        error: 'This request was automatically declined because it was not accepted 24 hours before the consultation.'
                    });
                }
                return res.send({
                    ok: false,
                    error: getStatusTransitionError(appointment, status)
                });
            }

            // guard against concurrent transitions by matching the previous status
            var write = await db.updateOne(Appointment, { ...query, status: appointment.status }, { $set: { status: status } });
            if (!write.matchedCount) {
                return res.send({ ok: false, error: 'The consultation status has changed. Refresh your consultations.' });
            }
            var updated = await db.findOne(Appointment, query, '-__v');
            return res.send({ ok: true, appointment: updated });
        } catch (err) {
            console.error('Error updating consultation status:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to update consultation status.'
            });
        }
    },

    /*
        executed when client requests `GET /api/faculty/availability`
        retrieves the weekly schedule and published slots for `req.query.facultyId`
    */
    getFacultyAvailability: async function (req, res) {
        try {
            var facultyId = typeof req.query.facultyId === 'string' ? req.query.facultyId.trim() : '';
            if (!facultyId) {
                return res.status(400).send({
                    ok: false,
                    error: 'Faculty ID is required.',
                    schedule: null,
                    slots: []
                });
            }

            var results = await Promise.all([
                db.findOne(Schedule, { facultyId: facultyId }, '-__v'),
                db.findMany(Slot, { facultyId: facultyId }, '-__v')
            ]);

            return res.send({
                ok: true,
                schedule: results[0],
                slots: results[1]
            });
        } catch (err) {
            console.error('Error loading faculty availability:', err);
            return res.status(500).send({
                ok: false,
                schedule: null,
                slots: []
            });
        }
    },

    /*
        executed when client submits `POST /api/faculty/slots` or `POST /api/faculty/slots/:id`
        validates faculty identity, slot fields, and editability before creating or updating a slot
    */
    postSaveSlot: serializeSlotWrite(async function (req, res) {
        try {
            var id = req.params.id;
            var body = req.body || {};
            var facultyId = typeof body.facultyId === 'string' ? body.facultyId.trim() : '';

            if (!facultyId) {
                return res.send({ ok: false, error: 'Sign in as faculty.' });
            }

            // verify that the referenced faculty account exists in MongoDB
            var faculty = await db.findOne(Faculty, { id: facultyId }, 'id');
            if (faculty == null) {
                return res.send({ ok: false, error: 'Sign in as faculty.' });
            }

            var facultySlots = await db.findMany(Slot, { facultyId: facultyId });
            var now = new Date();
            var existing = null;

            if (id) {
                var check = await checkSlotEditable(id, facultyId, facultySlots, now);
                if (check.error) {
                    return res.send({ ok: false, error: check.error });
                }
                existing = check.existing;
            }

            var candidate = buildSlotCandidate(body, facultyId, existing);
            var error = presentation.validateSlot(candidate, facultySlots, id)
                || (!clock.isFutureSlot(candidate, now) ? 'Choose a future date and start time.' : '');
            if (error) {
                return res.send({ ok: false, error: error });
            }

            if (id) {
                await db.updateOne(Slot, { id: id, facultyId: facultyId }, { $set: candidate });
                var updatedSlot = await db.findOne(Slot, { id: id }, '-__v');
                return res.send({ ok: true, id: id, slot: updatedSlot });
            }

            var created = await insertSlotWithRetry(candidate);
            return res.send(created);
        } catch (err) {
            console.error('Error saving consultation slot:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to save consultation slot.'
            });
        }
    }),

    /*
        executed when client submits `POST /api/faculty/slots/:id/remove`
        persists expired pending auto-declines and deletes an owned, unreferenced slot
    */
    postRemoveSlot: serializeSlotWrite(async function (req, res) {
        try {
            var id = req.params.id;
            var body = req.body || {};
            var facultyId = typeof body.facultyId === 'string' ? body.facultyId.trim() : '';
            var slot = await db.findOne(Slot, { id: id });

            if (slot == null || !facultyId || slot.facultyId !== facultyId) {
                return res.send({ ok: false, error: 'Reserved slots cannot be removed.' });
            }

            await declineExpiredAppointments();
            var appointments = await db.findMany(Appointment, { slotId: id });
            var now = new Date();
            if (presentation.hasActiveHolder(appointments, slot, now)) {
                return res.send({ ok: false, error: 'Reserved slots cannot be removed.' });
            }
            if (appointments.length > 0) {
                return res.send({ ok: false, error: 'This slot has appointment history and must be retained.' });
            }

            await db.deleteOne(Slot, { id: id, facultyId: facultyId });
            return res.send({ ok: true, slot: slot });
        } catch (err) {
            console.error('Error removing consultation slot:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to remove consultation slot.'
            });
        }
    }),

    /*
        executed when client submits `POST /api/faculty/schedule`
        validates faculty identity, publishes weekly consultation slots, and persists the `Schedule` document
    */
    postSaveSchedule: serializeSlotWrite(async function (req, res) {
        try {
            var body = req.body || {};
            var facultyId = typeof body.facultyId === 'string' ? body.facultyId.trim() : '';
            var schedule = body.schedule;

            if (!facultyId || !schedule || typeof schedule !== 'object') {
                return res.send({ ok: false, error: 'Sign in as faculty.' });
            }

            // verify that the referenced faculty account exists in MongoDB
            var faculty = await db.findOne(Faculty, { id: facultyId }, 'id');
            if (faculty == null) {
                return res.send({ ok: false, error: 'Sign in as faculty.' });
            }

            var rawLocation = typeof schedule.location === 'string' ? schedule.location : '';
            var rawExceptions = Array.isArray(schedule.exceptions) ? schedule.exceptions : [];
            var clampedWeeks = Math.max(1, Math.min(16, Number(schedule.weeks) || 4));

            var reads = await Promise.all([
                db.findMany(Slot, { facultyId: facultyId }),
                db.findMany(Slot, {}, 'id')
            ]);
            var existingFacultySlots = reads[0];
            var allSlotIds = reads[1];

            var facultySlotIds = existingFacultySlots.map(function (s) {
                return s.id;
            });
            await declineExpiredAppointments();
            var facultyAppointments = facultySlotIds.length > 0
                ? await db.findMany(Appointment, { slotId: { $in: facultySlotIds } })
                : [];

            var normalizedWeekly = presentation.normalizeWeeklyRows(schedule.weekly);
            var now = new Date();
            var result = presentation.publishSchedule({
                slots: existingFacultySlots,
                appointments: facultyAppointments,
                facultyId: facultyId,
                weekly: normalizedWeekly,
                exceptions: rawExceptions,
                location: rawLocation,
                campus: typeof schedule.campus === 'string' ? schedule.campus.trim() : '',
                today: format.toIso(now),
                now: now,
                nextId: presentation.createSlotIdGenerator(allSlotIds),
                weeks: clampedWeeks
            });

            if (!result.ok) {
                return res.send(result);
            }

            var scheduleDoc = {
                facultyId: facultyId,
                weekly: normalizedWeekly,
                exceptions: normalizeExceptions(rawExceptions),
                location: rawLocation.trim(),
                campus: typeof schedule.campus === 'string' ? schedule.campus.trim() : 'Manila',
                weeks: clampedWeeks
            };

            // Validate the document before making any slot writes.
            await new Schedule(scheduleDoc).validate();
            var previousSchedule = await db.findOne(Schedule, { facultyId: facultyId });
            var undo = [];
            var scheduleWriteAttempted = false;
            var updatedSlots;
            try {
                var desiredFacultySlots = toFacultySlotRecords(result.slots, facultyId);
                await syncFacultySlots(facultyId, existingFacultySlots, desiredFacultySlots, facultyAppointments, undo);
                scheduleWriteAttempted = true;
                await persistScheduleDocument(facultyId, scheduleDoc);
                updatedSlots = await db.findMany(Slot, { facultyId: facultyId }, '-__v');
            } catch (writeError) {
                var rollbackErrors = [];
                if (scheduleWriteAttempted) {
                    try {
                        if (previousSchedule) {
                            var previousFields = previousSchedule.toObject();
                            delete previousFields._id;
                            delete previousFields.__v;
                            await db.updateOne(Schedule, { facultyId: facultyId }, { $set: previousFields });
                        } else {
                            await db.deleteOne(Schedule, { facultyId: facultyId });
                        }
                    } catch (rollbackError) {
                        rollbackErrors.push(rollbackError);
                        console.error('Schedule document rollback failed:', rollbackError);
                    }
                }
                rollbackErrors = rollbackErrors.concat(await rollbackScheduleSlots(undo));
                if (rollbackErrors.length) {
                    console.error('Schedule publication failed and rollback was incomplete:', writeError);
                    return res.status(500).send({ ok: false, error: 'Unable to publish weekly schedule; recovery was incomplete. Reload and check availability.' });
                }
                throw writeError;
            }
            return res.send({
                ok: true,
                schedule: {
                    weekly: scheduleDoc.weekly,
                    exceptions: scheduleDoc.exceptions,
                    location: scheduleDoc.location,
                    campus: scheduleDoc.campus,
                    weeks: scheduleDoc.weeks
                },
                slots: updatedSlots
            });
        } catch (err) {
            console.error('Error publishing weekly schedule:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to publish weekly schedule.'
            });
        }
    })

};

/*
    exports the object `facultyController` (defined above)
    when another script exports from this file
*/
module.exports = facultyController;
