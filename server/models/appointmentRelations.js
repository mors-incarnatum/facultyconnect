const db = require('./db.js');
const Appointment = require('./AppointmentModel.js');
const Slot = require('./SlotModel.js');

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

module.exports = { findStudentAppointment, findFacultyAppointment };
