// Shared weekly schedule publication workflow.
const db = require('../config/db.js');
const Faculty = require('../models/FacultyModel.js');
const Slot = require('../models/SlotModel.js');
const Appointment = require('../models/AppointmentModel.js');
const Schedule = require('../models/ScheduleModel.js');
const format = require('../utils/format.js');
const presentation = require('../utils/presentation.js');
const { declineExpiredAppointments } = require('./appointmentService.js');
const { isDuplicateKey } = require('../utils/mongoErrors.js');
const CourseSection = require('../models/CourseSectionModel.js');
const enrollment = require('../utils/enrollment.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');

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

function buildReferencedMap(appointments) {
    var referenced = {};
    for (var i = 0; i < appointments.length; i++) {
        referenced[appointments[i].slotId] = true;
    }
    return referenced;
}

function slotKey(slot) {
    return slot.date + '|' + slot.start + '|' + slot.end;
}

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

async function insertNewSlotsWithRetry(newSlots) {
    for (var i = 0; i < newSlots.length; i++) {
        var slot = newSlots[i];
        for (var attempt = 0; attempt < MAX_ID_RETRIES; attempt++) {
            try {
                await db.insertOne(Slot, slot);
                break;
            } catch (err) {
                if (!isDuplicateKey(err, 'id') || attempt + 1 >= MAX_ID_RETRIES) {
                    throw err;
                }
                var allSlotIds = await db.findMany(Slot, {}, 'id');
                slot = Object.assign({}, slot, { id: presentation.createSlotIdGenerator(allSlotIds)() });
            }
        }
    }
}

async function syncFacultySlots(facultyId, existingSlots, desiredSlots, appointments) {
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

    await insertNewSlotsWithRetry(newSlots);

    for (var u = 0; u < changedSlots.length; u++) {
        var changed = changedSlots[u];
        await db.updateOne(Slot, { id: changed.id, facultyId: facultyId }, { $set: changed });
    }

    if (staleIds.length > 0) {
        var latestAppointments = await db.findMany(Appointment, { slotId: { $in: staleIds } });
        var latestReferences = buildReferencedMap(latestAppointments);
        var removableIds = staleIds.filter(function (id) { return !latestReferences[id]; });
        if (removableIds.length) {
            await db.deleteMany(Slot, { facultyId: facultyId, id: { $in: removableIds } });
        }
    }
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

    var reads = await Promise.all([
        db.findMany(Slot, { facultyId: facultyId }),
        db.findMany(Slot, {}, 'id'),
        db.findMany(CourseSection, { facultyId: facultyId, term: classPolicy.CURRENT_TERM }, '-_id -__v', { lean: true })
    ]);
    var existingFacultySlots = reads[0];
    var allSlotIds = reads[1];
    var facultySections = reads[2];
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

    await new Schedule(scheduleDoc).validate();

    var desiredSlots = toFacultySlotRecords(generated.slots, facultyId);
    for (var s = 0; s < desiredSlots.length; s++) {
        var desiredSlot = desiredSlots[s];
        var conflict = enrollment.findClassScheduleConflict(desiredSlot, facultySections);
        if (conflict) {
            return {
                status: 409,
                data: {
                    ok: false,
                    error: 'Weekly schedule overlaps with your ' + conflict.courseCode + ' (' + conflict.section + ') class schedule on ' + desiredSlot.date + ' (' + desiredSlot.start + '–' + desiredSlot.end + ').'
                }
            };
        }
    }
    await syncFacultySlots(facultyId, existingFacultySlots, desiredSlots, facultyAppointments);
    await db.updateOne(Schedule, { facultyId: facultyId }, { $set: scheduleDoc }, { upsert: true });
    var updatedSlots = await db.findMany(Slot, { facultyId: facultyId }, '-_id -__v');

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
            slots: updatedSlots
        }
    };
}

module.exports = {
    publishFacultySchedule: publishFacultySchedule
};
