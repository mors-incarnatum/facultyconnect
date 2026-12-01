// Shared weekly schedule publication workflow used by HTTP handlers and startup recovery.
const db = require('./db.js');
const Faculty = require('./FacultyModel.js');
const Slot = require('./SlotModel.js');
const Appointment = require('./AppointmentModel.js');
const Schedule = require('./ScheduleModel.js');
const format = require('../utils/format.js');
const presentation = require('../utils/presentation.js');
const { declineExpiredAppointments } = require('./appointmentExpiry.js');
const { isDuplicateKey } = require('./mongoErrors.js');

// Bound retries for globally generated slot IDs after duplicate-key collisions.
const MAX_ID_RETRIES = 3;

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
    var sorted = list.map(function (entry) {
        return presentation.normalizeExceptionRange(entry);
    }).sort(function (a, b) {
        return a.start.localeCompare(b.start) || a.end.localeCompare(b.end);
    });
    var merged = [];
    sorted.forEach(function (range) {
        var previous = merged[merged.length - 1];
        if (previous && range.start <= format.addDays(previous.end, 1)) {
            if (range.end > previous.end) previous.end = range.end;
            return;
        }
        merged.push({ start: range.start, end: range.end });
    });
    return merged;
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
    applies a validated schedule publication with durable intent, slot reconciliation,
    rollback on partial failure, and a marker-version guarded commit
*/
async function applySchedulePublication(options) {
    var facultyId = options.facultyId;
    var scheduleDoc = options.scheduleDoc;
    var desiredSlots = options.desiredSlots;
    var existingSlots = options.existingSlots;
    var appointments = options.appointments;
    var undo = [];
    var commitAttempted = false;
    var publicationVersion = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    var claimed = false;
    var claim = null;

    try {
        claim = await claimPublication(facultyId, scheduleDoc, desiredSlots, publicationVersion, existingSlots);
        claimed = true;
        await syncFacultySlots(facultyId, existingSlots, desiredSlots, appointments, undo);
        var updatedSlots = await db.findMany(Slot, { facultyId: facultyId }, '-_id -__v');
        commitAttempted = true;
        await persistScheduleDocument(facultyId, Object.assign({}, scheduleDoc, { publication: null }), publicationVersion);
        return { slots: updatedSlots };
    } catch (writeError) {
        if (commitAttempted) {
            writeError.publicationOutcome = 'pending';
            throw writeError;
        }

        var rollbackErrors = await rollbackScheduleSlots(undo);
        if (rollbackErrors.length) {
            writeError.publicationOutcome = 'rollback-incomplete';
            throw writeError;
        }

        // Keep the durable marker until all rollback writes have succeeded.
        if (publicationVersion && claimed) {
            if (claim.inserted) {
                await db.deleteOne(Schedule, { facultyId: facultyId, 'publication.version': publicationVersion });
            } else {
                await db.updateOne(Schedule, { facultyId: facultyId, 'publication.version': publicationVersion }, { $unset: { publication: 1 } });
            }
        }
        throw writeError;
    }
}

/*
    owns schedule normalization, validation, snapshots, generation, and persistence
    while returning an HTTP-independent status/data result for the route controller
*/
async function publishFacultySchedule(facultyId, schedule) {
    if (!schedule || typeof schedule !== 'object') {
        return { status: 400, data: { ok: false, error: 'A valid schedule is required.' } };
    }

    var rawLocation = schedule.location;
    var rawExceptions = schedule.exceptions;
    var clampedWeeks = schedule.weeks;
    var normalizedWeekly = presentation.normalizeWeeklyRows(schedule.weekly);
    var inputError = presentation.validateScheduleInputs(rawLocation, normalizedWeekly, rawExceptions);
    if (inputError) {
        return { status: 400, data: { ok: false, error: inputError } };
    }

    var faculty = await db.findOne(Faculty, { id: facultyId }, 'id');
    if (faculty == null) {
        return { status: 404, data: { ok: false, error: 'Faculty account not found.' } };
    }

    // Resolve durable interrupted work before reading the snapshot to publish.
    await reconcilePendingPublications(facultyId);

    var reads = await Promise.all([
        db.findMany(Slot, { facultyId: facultyId }),
        db.findMany(Slot, {}, 'id')
    ]);
    var existingFacultySlots = reads[0];
    var allSlotIds = reads[1];
    var facultySlotIds = existingFacultySlots.map(function (slot) { return slot.id; });

    await declineExpiredAppointments();
    var facultyAppointments = facultySlotIds.length
        ? await db.findMany(Appointment, { slotId: { $in: facultySlotIds } })
        : [];

    var now = new Date();
    var generated = presentation.publishSchedule({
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
    if (!generated.ok) {
        return { status: 409, data: generated };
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

    try {
        var desiredSlots = toFacultySlotRecords(generated.slots, facultyId);
        var publication = await applySchedulePublication({
            facultyId: facultyId,
            scheduleDoc: scheduleDoc,
            desiredSlots: desiredSlots,
            existingSlots: existingFacultySlots,
            appointments: facultyAppointments
        });
        return {
            status: 200,
            data: {
                ok: true,
                schedule: {
                    weekly: scheduleDoc.weekly,
                    exceptions: scheduleDoc.exceptions,
                    location: scheduleDoc.location,
                    campus: scheduleDoc.campus,
                    weeks: scheduleDoc.weeks
                },
                slots: publication.slots
            }
        };
    } catch (writeError) {
        if (writeError && writeError.publicationOutcome === 'pending') {
            return { status: 500, data: { ok: false, error: 'Schedule publication outcome is pending recovery. Reload and retry.' } };
        }
        if (writeError && writeError.publicationOutcome === 'rollback-incomplete') {
            return { status: 500, data: { ok: false, error: 'Unable to publish weekly schedule; recovery was incomplete. Reload and check availability.' } };
        }
        if (writeError && writeError.message === 'A schedule publication is already in progress.') {
            return { status: 409, data: { ok: false, error: writeError.message } };
        }
        throw writeError;
    }
}

module.exports = {
    publishFacultySchedule: publishFacultySchedule,
    reconcilePendingPublications: reconcilePendingPublications
};
