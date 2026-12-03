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
const { isWeeklySlotId } = require('../utils/slotOccurrence.js');
const { businessDate } = require('../../shared/businessTime.mjs');
const CourseSection = require('../models/CourseSectionModel.js');
const enrollment = require('../utils/enrollment.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');

const SLOT_FIELDS = ['date', 'start', 'end', 'mode', 'location', 'source'];

function slotChanged(existing, desired) {
    return SLOT_FIELDS.some(field => existing[field] !== desired[field])
        || (existing.campus || '') !== (desired.campus || '');
}

function referencedSlotIds(appointments) {
    return new Set(appointments.map(appointment => appointment.slotId));
}

function slotKey(slot) {
    return slot.date + '|' + slot.start + '|' + slot.end;
}

function reconcileSlotIds(existingById, desiredSlots) {
    const desiredIds = new Set(desiredSlots.map(slot => slot.id));
    const reusableByKey = new Map();
    for (const slot of existingById.values()) {
        if (desiredIds.has(slot.id)) {
            continue;
        }
        if (slot.source === 'weekly' && !isWeeklySlotId(slot.id)) {
            reusableByKey.set(slotKey(slot), slot.id);
        }
    }

    return desiredSlots.map(slot => {
        if (existingById.has(slot.id)) {
            return slot;
        }
        const key = slotKey(slot);
        const reusableId = reusableByKey.get(key);
        if (reusableId === undefined) {
            return slot;
        }
        reusableByKey.delete(key);
        return { ...slot, id: reusableId };
    });
}

async function insertNewSlots(newSlots) {
    for (const slot of newSlots) {
        try {
            await db.insertOne(Slot, slot);
        } catch (err) {
            if (!isDuplicateKey(err, 'id')) {
                throw err;
            }
            const existing = await db.findOne(Slot, { id: slot.id, facultyId: slot.facultyId });
            if (!existing || slotChanged(existing, slot)) {
                throw err;
            }
        }
    }
}

function planSlotChanges(existingSlots, desiredSlots, appointments) {
    const existingById = new Map(existingSlots.map(slot => [slot.id, slot]));
    const reconciledSlots = reconcileSlotIds(existingById, desiredSlots);
    const desiredIds = new Set(reconciledSlots.map(slot => slot.id));
    const referencedIds = referencedSlotIds(appointments);
    const staleIds = existingSlots.map(slot => slot.id)
        .filter(id => !desiredIds.has(id) && !referencedIds.has(id));

    const changedSlots = [];
    const newSlots = [];
    for (const nextSlot of reconciledSlots) {
        const current = existingById.get(nextSlot.id);
        if (!current) {
            newSlots.push(nextSlot);
            continue;
        }
        if (!referencedIds.has(current.id) && slotChanged(current, nextSlot)) {
            changedSlots.push(nextSlot);
        }
    }
    return { newSlots, changedSlots, staleIds };
}

async function removeUnreferencedSlots(facultyId, staleIds) {
    if (!staleIds.length) {
        return;
    }
    // Recheck references immediately before deleting stale slots.
    const latestAppointments = await db.findMany(Appointment, { slotId: { $in: staleIds } });
    const latestReferences = referencedSlotIds(latestAppointments);
    const removableIds = staleIds.filter(id => !latestReferences.has(id));
    if (removableIds.length) {
        await db.deleteMany(Slot, { facultyId, id: { $in: removableIds } });
    }
}

async function syncFacultySlots(facultyId, existingSlots, desiredSlots, appointments) {
    const { newSlots, changedSlots, staleIds } = planSlotChanges(existingSlots, desiredSlots, appointments);
    await insertNewSlots(newSlots);
    for (const changed of changedSlots) {
        await db.updateOne(Slot, { id: changed.id, facultyId }, { $set: changed });
    }
    await removeUnreferencedSlots(facultyId, staleIds);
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
            if (range.end > previous.end) {
                previous.end = range.end;
            }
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

async function loadFacultyScheduleState(facultyId) {
    var reads = await Promise.all([
        db.findMany(Slot, { facultyId: facultyId }),
        db.findMany(CourseSection, { facultyId: facultyId, term: classPolicy.CURRENT_TERM }, '-_id -__v', { lean: true })
    ]);
    var slots = reads[0];
    var facultySlotIds = slots.map(function (slot) { return slot.id; });

    await declineExpiredAppointments();
    var appointments = [];
    if (facultySlotIds.length) {
        appointments = await db.findMany(Appointment, { slotId: { $in: facultySlotIds } });
    }

    return { slots: slots, sections: reads[1], appointments: appointments };
}

function normalizePublishedSchedule(schedule, weekly) {
    var campusValue = 'Manila';
    if (typeof schedule.campus === 'string') {
        campusValue = schedule.campus.trim();
    }
    return {
        weekly,
        exceptions: normalizeExceptions(schedule.exceptions),
        location: schedule.location.trim(),
        campus: campusValue,
        weeks: schedule.weeks
    };
}

function findClassConflict(slots, sections) {
    for (var i = 0; i < slots.length; i++) {
        var slot = slots[i];
        var conflict = enrollment.findClassScheduleConflict(slot, sections);
        if (conflict) {
            return {
                error: 'Weekly schedule overlaps with your ' + conflict.courseCode + ' (' + conflict.section + ') class schedule on ' + slot.date + ' (' + slot.start + '–' + slot.end + ').'
            };
        }
    }
    return null;
}

async function publishFacultySchedule(facultyId, schedule) {
    if (!schedule || typeof schedule !== 'object') {
        return { status: 400, data: { ok: false, error: 'A valid schedule is required.' } };
    }

    const { location, exceptions, weeks, campus } = schedule;
    const weekly = presentation.normalizeWeeklyRows(schedule.weekly);
    const inputError = presentation.validateScheduleInputs(location, weekly, exceptions);
    if (inputError) {
        return { status: 400, data: { ok: false, error: inputError } };
    }

    const faculty = await db.findOne(Faculty, { id: facultyId }, 'id');
    if (faculty == null) {
        return { status: 404, data: { ok: false, error: 'Faculty account not found.' } };
    }

    const { slots, sections, appointments } = await loadFacultyScheduleState(facultyId);
    const now = new Date();
    var trimmedCampus = '';
    if (typeof campus === 'string') {
        trimmedCampus = campus.trim();
    }
    const generated = presentation.publishSchedule({
        slots,
        appointments,
        facultyId,
        weekly,
        exceptions,
        location,
        campus: trimmedCampus,
        today: businessDate(now),
        now,
        weeks
    });
    if (!generated.ok) {
        return { status: 409, data: generated };
    }

    const publishedSchedule = normalizePublishedSchedule(schedule, weekly);
    const scheduleDoc = { facultyId, ...publishedSchedule };
    await new Schedule(scheduleDoc).validate();

    const desiredSlots = toFacultySlotRecords(generated.slots, facultyId);
    const classConflict = findClassConflict(desiredSlots, sections);
    if (classConflict) {
        return { status: 409, data: { ok: false, error: classConflict.error } };
    }
    await syncFacultySlots(facultyId, slots, desiredSlots, appointments);
    await db.updateOne(Schedule, { facultyId }, { $set: scheduleDoc }, { upsert: true });
    const updatedSlots = await db.findMany(Slot, { facultyId }, '-_id -__v');

    return {
        status: 200,
        data: {
            ok: true,
            schedule: publishedSchedule,
            slots: updatedSlots
        }
    };
}

module.exports = {
    publishFacultySchedule: publishFacultySchedule
};
