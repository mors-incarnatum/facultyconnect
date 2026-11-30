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
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');

// maximum retry attempts when a generated slot ID collides concurrently
const MAX_ID_RETRIES = 3;

// rejects overlapping schedule publications before the shared write queue can
// serialize them into two separate successful publications
const schedulePublicationInFlight = new Set();

/*
    prevents a second structurally valid publication for the same faculty from
    waiting in the write queue and publishing after the first clears its marker
*/
function rejectOverlappingSchedulePublication(handler) {
    return function (req, res, next) {
        var body = req.body || {};
        var facultyId = req.actor && req.actor.id;
        var schedule = body.schedule;

        // Preserve the controller's existing validation response for malformed bodies.
        if (!facultyId || !schedule || typeof schedule !== 'object' || !Array.isArray(schedule.weekly)) {
            return handler(req, res, next);
        }

        if (schedulePublicationInFlight.has(facultyId)) {
            return res.status(409).send({ ok: false, error: 'A schedule publication is already in progress.' });
        }

        schedulePublicationInFlight.add(facultyId);
        return Promise.resolve(handler(req, res, next)).finally(function () {
            schedulePublicationInFlight.delete(facultyId);
        });
    };
}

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
async function persistScheduleDocument(facultyId, scheduleDoc, version) {
    var cleanSchedule = Object.assign({}, scheduleDoc);
    delete cleanSchedule.publication;
    var write = await db.updateOne(Schedule, { facultyId: facultyId, 'publication.version': version }, {
        $set: cleanSchedule,
        $unset: { publication: 1 }
    });
    if (write.matchedCount !== 1) {
        throw new Error('Schedule publication marker changed before commit.');
    }
}

/*
    Writes a recoverable publication intent before any generated slot is changed.
    The desired slot set is deliberately stored with the marker so restart recovery
    never has to guess ownership from dates or source alone.
*/
async function claimPublication(facultyId, scheduleDoc, desiredSlots, version, initialSlots) {
    var marker = {
        status: 'pending',
        version: version,
        schedule: scheduleDoc,
        desiredSlots: desiredSlots,
        initialSlots: (initialSlots || []).map(function (s) { return s.toObject ? s.toObject() : s; }),
        createdAt: new Date()
    };
    var existing = await db.findOne(Schedule, { facultyId: facultyId });
    if (existing) {
        var claim = await db.updateOne(Schedule, {
            facultyId: facultyId,
            $or: [{ publication: null }, { publication: { $exists: false } }, { 'publication.status': { $ne: 'pending' } }]
        }, { $set: { publication: marker } });
        if (!claim.matchedCount) {
            throw new Error('A schedule publication is already in progress.');
        }
    } else {
        await db.insertOne(Schedule, { facultyId: facultyId, weekly: [], publication: marker });
        return { marker: marker, inserted: true };
    }
    return { marker: marker, inserted: false };
}

/* Replays pending publication intents during startup; safe to call repeatedly. */
async function reconcilePendingPublications(facultyId) {
    var pendingQuery = { 'publication.status': 'pending' };
    if (facultyId) pendingQuery.facultyId = facultyId;
    var pending = await db.findMany(Schedule, pendingQuery);
    for (var i = 0; i < pending.length; i++) {
        var entry = pending[i];
        var marker = entry.publication;
        try {
            var slots = await db.findMany(Slot, { facultyId: entry.facultyId });
            // Replay may only reconcile weekly slots represented by the intent.
            // Preserve one-off slots created after the interruption.
            var desiredIds = {};
            (marker.desiredSlots || []).forEach(function (s) { desiredIds[s.id] = true; });
            var preimages = {};
            (marker.initialSlots || []).forEach(function (s) { preimages[s.id] = s; });
            slots = slots.filter(function (s) {
                var p = preimages[s.id];
                return desiredIds[s.id] || (p && ['facultyId', 'date', 'start', 'end', 'mode', 'location', 'campus', 'source'].every(function (k) { return (p[k] || '') === (s[k] || ''); }));
            });
            var ids = slots.map(function (s) { return s.id; });
            var appointments = ids.length ? await db.findMany(Appointment, { slotId: { $in: ids } }) : [];
            var undo = [];
            await syncFacultySlots(entry.facultyId, slots, marker.desiredSlots || [], appointments, undo);
            await persistScheduleDocument(entry.facultyId, Object.assign({}, marker.schedule, { publication: null }), marker.version);
        } catch (err) {
            throw new Error('Pending schedule publication recovery failed for ' + entry.facultyId + ': ' + err.message);
        }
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
    getFacultyWorkspace: validation.withValidation([
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            var facultyId = req.actor.id;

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
            return httpErrors.respondError(res, err, 'Unable to load faculty workspace.');
        }
    }),

    /*
        executed when client requests `GET /api/faculty/consultations`
        loads the current faculty member's consultations with optional status filtering
    */
    getFacultyConsultations: validation.withValidation([
        validation.validateQuery(['status'], [], { status: 20 }, validation.consultationStatusQueryCheck)
    ], async function (req, res) {
        try {
            var facultyId = req.actor.id;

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
            var facultyId = req.actor.id;
            var appointment = await db.findOne(Appointment, { id: req.params.id });
            var ownedSlot = appointment ? await db.findOne(Slot, { id: appointment.slotId, facultyId: facultyId }) : null;
            var effective = appointment && ownedSlot
                ? await findAppointments({ id: req.params.id, slotId: ownedSlot.id }, null, [ownedSlot])
                : [];
            var result = effective.length ? effective[0] : null;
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
    ], async function (req, res) {
        try {
            var query = { id: req.params.id };
            var body = req.body || {};
            var status = typeof body.status === 'string' ? body.status.trim() : '';

            var appointment = await db.findOne(Appointment, query);
            if (appointment == null) {
                return res.status(404).send({ ok: false, error: 'Consultation not found.' });
            }

            var slot = await db.findOne(Slot, { id: appointment.slotId });
            if (slot == null) {
                return res.status(404).send({ ok: false, error: 'Consultation not found.' });
            }

            // verify that the requesting faculty member owns the slot for this consultation
            var facultyId = req.actor.id;
            if (slot.facultyId !== facultyId) {
                return res.status(404).send({ ok: false, error: 'Consultation not found.' });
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
                    return res.status(409).send({
                        ok: false,
                        error: 'This request was automatically declined because it was not accepted 24 hours before the consultation.'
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
            var updated = await db.findOne(Appointment, query, '-__v');
            return res.send({ ok: true, appointment: updated });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to update consultation status.');
        }
    }),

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
                db.findOne(Schedule, { facultyId: facultyId }, '-__v'),
                db.findMany(Slot, { facultyId: facultyId }, '-__v')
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
        if (req.params && req.params.id) checks.unshift(validation.validateIdParam);
        return checks;
    }, serializeSlotWrite(async function (req, res) {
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
                if (check.error) {
                    return res.status(409).send({ ok: false, error: check.error });
                }
                existing = check.existing;
            }

            var candidate = buildSlotCandidate(body, facultyId, existing);
            var error = presentation.validateSlot(candidate, facultySlots, id)
                || (!clock.isFutureSlot(candidate, now) ? 'Choose a future date and start time.' : '');
            if (error) {
                var isOverlap = error === 'This time overlaps an existing slot.';
                return res.status(isOverlap ? 409 : 400).send({ ok: false, error: error });
            }

            if (id) {
                var write = await db.updateOne(Slot, { id: id, facultyId: facultyId }, { $set: candidate });
                if (!write.matchedCount) {
                    return res.status(409).send({ ok: false, error: 'The slot changed. Refresh availability and retry.' });
                }
                var updatedSlot = await db.findOne(Slot, { id: id }, '-__v');
                return res.send({ ok: true, id: id, slot: updatedSlot });
            }

            var created = await insertSlotWithRetry(candidate);
            return created.ok
                ? res.send(created)
                : res.status(409).send(created);
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to save consultation slot.');
        }
    })),

    /*
        executed when client submits `POST /api/faculty/slots/:id/remove`
        persists expired pending auto-declines and deletes an owned, unreferenced slot
    */
    postRemoveSlot: validation.withValidation([
        validation.validateIdParam,
        validation.validateBody([], [], {})
    ], serializeSlotWrite(async function (req, res) {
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
            return res.send({ ok: true, slot: slot });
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
    ], rejectOverlappingSchedulePublication(serializeSlotWrite(async function (req, res) {
        try {
            var body = req.body || {};
            var facultyId = req.actor.id;
            var schedule = body.schedule;

            if (!schedule || typeof schedule !== 'object') {
                return res.status(400).send({ ok: false, error: 'A valid schedule is required.' });
            }

            var rawLocation = schedule.location;
            var rawExceptions = schedule.exceptions;
            var clampedWeeks = schedule.weeks;
            var normalizedWeekly = presentation.normalizeWeeklyRows(schedule.weekly);
            var inputError = presentation.validateScheduleInputs(rawLocation, normalizedWeekly, rawExceptions);
            if (inputError) {
                return res.status(400).send({ ok: false, error: inputError });
            }

            // verify that the referenced faculty account exists in MongoDB
            var faculty = await db.findOne(Faculty, { id: facultyId }, 'id');
            if (faculty == null) {
                return res.status(404).send({ ok: false, error: 'Faculty account not found.' });
            }

            // Resolve this faculty's durable interrupted publication before taking
            // a new snapshot, while retaining the route's existing write lock.
            await reconcilePendingPublications(facultyId);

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
                return res.status(409).send(result);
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
            var undo = [];
            var commitAttempted = false;
            var publicationVersion = null;
            var claimed = false;
            var claim = null;
            var updatedSlots;
            try {
                var desiredFacultySlots = toFacultySlotRecords(result.slots, facultyId);
                publicationVersion = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
                claim = await claimPublication(facultyId, scheduleDoc, desiredFacultySlots, publicationVersion, existingFacultySlots);
                claimed = true;
                await syncFacultySlots(facultyId, existingFacultySlots, desiredFacultySlots, facultyAppointments, undo);
                updatedSlots = await db.findMany(Slot, { facultyId: facultyId }, '-__v');
                commitAttempted = true;
                await persistScheduleDocument(facultyId, Object.assign({}, scheduleDoc, { publication: null }), publicationVersion);
            } catch (writeError) {
                var rollbackErrors = [];
                if (commitAttempted) {
                    return res.status(500).send({ ok: false, error: 'Schedule publication outcome is pending recovery. Reload and retry.' });
                }
                rollbackErrors = rollbackErrors.concat(await rollbackScheduleSlots(undo));
                if (rollbackErrors.length) {
                    return res.status(500).send({ ok: false, error: 'Unable to publish weekly schedule; recovery was incomplete. Reload and check availability.' });
                }
                // The durable marker is no longer needed only after every rollback
                // write has succeeded; otherwise startup reconciliation must retry it.
                if (publicationVersion && claimed) {
                    if (claim.inserted) {
                        await db.deleteOne(Schedule, { facultyId: facultyId, 'publication.version': publicationVersion });
                    } else {
                        await db.updateOne(Schedule, { facultyId: facultyId, 'publication.version': publicationVersion }, { $unset: { publication: 1 } });
                    }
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
            if (err && err.message === 'A schedule publication is already in progress.') {
                return res.status(409).send({ ok: false, error: err.message });
            }
            return httpErrors.respondError(res, err, 'Unable to publish weekly schedule.');
        }
    })))

};

/*
    exports the object `facultyController` (defined above)
    when another script exports from this file
*/
module.exports = facultyController;

module.exports.reconcilePendingPublications = reconcilePendingPublications;
