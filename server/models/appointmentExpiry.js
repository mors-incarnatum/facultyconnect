// import module db from ./db.js
const db = require('./db.js');

// import module Appointment from ./AppointmentModel.js
const Appointment = require('./AppointmentModel.js');

// import module Slot from ./SlotModel.js
const Slot = require('./SlotModel.js');

// import module presentation from ../utils/presentation.js
const presentation = require('../utils/presentation.js');

/*
    identifies slot IDs whose pending appointments have passed the 24-hour
    request deadline relative to the given timestamp
*/
async function expiredSlotIds(appointments, now, knownSlots) {
    const pendingIds = appointments.filter(a => a.status === 'pending').map(a => a.slotId);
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
    const pending = await db.findMany(Appointment, { status: 'pending' }, 'slotId status');
    const expired = await expiredSlotIds(pending, now || new Date());
    if (expired.size) {
        await db.updateMany(Appointment, { slotId: { $in: [...expired] }, status: 'pending' }, {
            $set: { status: 'declined', autoDeclined: true }
        });
    }
}

/*
    queries appointments matching filter/status while persisting and reflecting
    any newly expired pending consultations immediately on read
*/
async function findAppointments(filter, status, knownSlots) {
    const query = { ...filter };
    if (status) {
        query.status = status === 'declined' ? { $in: ['declined', 'pending'] } : status;
    }
    const records = await db.findMany(Appointment, query, '-__v', { lean: true });
    const expired = await expiredSlotIds(records, new Date(), knownSlots);
    if (expired.size) {
        await db.updateMany(Appointment, { slotId: { $in: [...expired] }, status: 'pending' }, {
            $set: { status: 'declined', autoDeclined: true }
        });
    }
    return records.map(function (appointment) {
        if (appointment.status === 'pending' && expired.has(appointment.slotId)) {
            return { ...appointment, status: 'declined', autoDeclined: true };
        }
        return appointment;
    }).filter(appointment => !status || appointment.status === status);
}

// exports the appointment expiry helpers for startup sweeps and read queries
module.exports = { declineExpiredAppointments, findAppointments };
