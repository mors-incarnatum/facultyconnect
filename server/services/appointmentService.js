const db = require('../config/db.js');
const Appointment = require('../models/AppointmentModel.js');
const Slot = require('../models/SlotModel.js');
const presentation = require('../utils/presentation.js');
const appointmentPolicy = require('../../shared/appointmentPolicy.mjs');

/*
    identifies slot IDs whose pending appointments have passed the 24-hour
    request deadline relative to the given timestamp
*/
async function expiredSlotIds(appointments, now, knownSlots) {
    const pendingIds = appointments.filter(a => a.status === appointmentPolicy.PENDING).map(a => a.slotId);
    if (!pendingIds.length) {
        return new Set();
    }
    const slots = knownSlots || await db.findMany(Slot, { id: { $in: pendingIds } }, 'id date start');
    return new Set(slots.filter(slot => !presentation.isRequestOpen(slot, now)).map(slot => slot.id));
}

/*
    transitions all expired pending appointments in the database to declined
    with autoDeclined set to true; a delayed sweep only affects records that
    are still pending
*/
async function declineExpiredAppointments(now) {
    const pending = await db.findMany(Appointment, { status: appointmentPolicy.PENDING }, 'slotId status');
    const expired = await expiredSlotIds(pending, now || new Date());
    if (expired.size) {
        await db.updateMany(Appointment, { slotId: { $in: [...expired] }, status: appointmentPolicy.PENDING }, {
            $set: { status: appointmentPolicy.DECLINED, autoDeclined: true }
        });
    }
}

/*
    queries appointments matching filter/status and reflects newly expired
    pending consultations without writing during a read
*/
async function findAppointments(filter, status, knownSlots) {
    const query = { ...filter };
    if (status) {
        query.status = status === appointmentPolicy.DECLINED
            ? { $in: [appointmentPolicy.DECLINED, appointmentPolicy.PENDING] }
            : status;
    }
    const records = await db.findMany(Appointment, query, '-_id -__v', { lean: true });
    const expired = await expiredSlotIds(records, new Date(), knownSlots);
    // Do not persist during GET/read paths. The returned projection still
    // reflects the derived expiry state for the current request.
    return records.map(function (appointment) {
        var clean = { ...appointment };
        delete clean._id;
        delete clean.__v;
        if (appointment.status === appointmentPolicy.PENDING && expired.has(appointment.slotId)) {
            clean.status = appointmentPolicy.DECLINED;
            clean.autoDeclined = true;
        }
        return clean;
    }).filter(appointment => !status || appointment.status === status);
}

async function findStudentAppointments(filter, status, knownSlots) {
    const appointments = await findAppointments(filter, status, knownSlots);
    const slotIds = appointments.map(function (appointment) { return appointment.slotId; }).filter(Boolean);
    if (!slotIds.length) return appointments;
    const slots = knownSlots || await db.findMany(Slot, { id: { $in: slotIds } }, 'id mode location', { lean: true });
    const byId = new Map(slots.map(function (slot) { return [slot.id, slot]; }));
    return appointments.map(function (appointment) {
        const slot = byId.get(appointment.slotId);
        if (!slot || slot.mode !== 'online' || appointment.status !== 'confirmed') return appointment;
        return Object.assign({}, appointment, { joinLocation: slot.location || '' });
    });
}

async function findStudentAppointment(id, studentId) {
    const appointment = await db.findOne(Appointment, { id: id, studentId: studentId });
    if (appointment == null) return null;

    const slot = await db.findOne(Slot, { id: appointment.slotId });
    return { appointment: appointment, slot: slot };
}

async function findFacultyAppointment(id, facultyId) {
    const appointment = await db.findOne(Appointment, { id: id });
    if (appointment == null) return null;

    const slot = await db.findOne(Slot, { id: appointment.slotId, facultyId: facultyId });
    return slot == null ? null : { appointment: appointment, slot: slot };
}

module.exports = {
    declineExpiredAppointments: declineExpiredAppointments,
    findAppointments: findAppointments,
    findStudentAppointments: findStudentAppointments,
    findStudentAppointment: findStudentAppointment,
    findFacultyAppointment: findFacultyAppointment
};
