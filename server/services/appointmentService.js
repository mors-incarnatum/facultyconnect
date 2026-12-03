const db = require('../config/db.js');
const Appointment = require('../models/AppointmentModel.js');
const Slot = require('../models/SlotModel.js');
const clock = require('../utils/clock.js');
const enrollment = require('../utils/enrollment.js');
const presentation = require('../utils/presentation.js');
const { recordServerActivity } = require('../utils/backendActivity.js');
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
        const result = await db.updateMany(Appointment, { slotId: { $in: [...expired] }, status: appointmentPolicy.PENDING }, {
            $set: { status: appointmentPolicy.DECLINED, autoDeclined: true }
        });
        if (result.modifiedCount > 0) {
            recordServerActivity('Expired consultations declined', 'completed', `${result.modifiedCount} updated`);
        }
    }
}

/*
    queries appointments matching filter/status and reflects newly expired
    pending consultations without writing during a read
*/
async function findAppointments(filter, status, knownSlots) {
    const query = { ...filter };
    if (status) {
        if (status === appointmentPolicy.DECLINED) {
            query.status = { $in: [appointmentPolicy.DECLINED, appointmentPolicy.PENDING] };
        } else {
            query.status = status;
        }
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

function isConfirmedOnlineSlot(slot, appointment) {
    if (!slot || slot.mode !== 'online') {
        return false;
    }
    return appointment.status === 'confirmed';
}

async function findStudentAppointments(filter, status, knownSlots) {
    const appointments = await findAppointments(filter, status, knownSlots);
    const slotIds = appointments.map(function (appointment) { return appointment.slotId; }).filter(Boolean);
    if (!slotIds.length) {
        return appointments;
    }
    const slots = knownSlots || await db.findMany(Slot, { id: { $in: slotIds } }, 'id mode location', { lean: true });
    const byId = new Map(slots.map(function (slot) { return [slot.id, slot]; }));
    return appointments.map(function (appointment) {
        const slot = byId.get(appointment.slotId);
        if (!isConfirmedOnlineSlot(slot, appointment)) {
            return appointment;
        }
        return Object.assign({}, appointment, { joinLocation: slot.location || '' });
    });
}

async function findStudentAppointment(id, studentId) {
    const appointment = await db.findOne(Appointment, { id: id, studentId: studentId });
    if (appointment == null) {
        return null;
    }

    const slot = await db.findOne(Slot, { id: appointment.slotId });
    return { appointment: appointment, slot: slot };
}

async function findFacultyAppointment(id, facultyId) {
    const appointment = await db.findOne(Appointment, { id: id });
    if (appointment == null) {
        return null;
    }

    const slot = await db.findOne(Slot, { id: appointment.slotId, facultyId: facultyId });
    if (slot == null) {
        return null;
    }
    return { appointment: appointment, slot: slot };
}

function resolveCurrentDate(now) {
    if (now instanceof Date) {
        return now;
    }
    return new Date();
}

function isActiveAppointmentForSlot(appt, targetSlot, now) {
    if (!appt || !targetSlot) {
        return false;
    }
    if (appt.slotId !== targetSlot.id) {
        return false;
    }
    if (!appointmentPolicy.ACTIVE.includes(appt.status)) {
        return false;
    }
    return !presentation.shouldAutoDecline(appt, targetSlot, now);
}

function findActiveSlotHolderFromList(activeAppointments, targetSlot, now) {
    for (let i = 0; i < activeAppointments.length; i += 1) {
        if (isActiveAppointmentForSlot(activeAppointments[i], targetSlot, now)) {
            return activeAppointments[i];
        }
    }
    return null;
}

function resolveAppointmentSlot(appt, targetSlot) {
    if (!appt) {
        return null;
    }
    if (appt.slot) {
        return appt.slot;
    }
    if (targetSlot && appt.slotId === targetSlot.id) {
        return targetSlot;
    }
    return null;
}

function slotsTimeOverlap(first, second) {
    if (!first || !second) {
        return false;
    }
    if (first.date !== second.date) {
        return false;
    }
    return first.start < second.end && second.start < first.end;
}

function isStudentConflictMatch(appt, student, targetSlot, now) {
    if (!appt || !student) {
        return false;
    }
    if (appt.studentId !== student.id) {
        return false;
    }
    if (!appointmentPolicy.ACTIVE.includes(appt.status)) {
        return false;
    }
    const apptSlot = resolveAppointmentSlot(appt, targetSlot);
    if (presentation.shouldAutoDecline(appt, apptSlot, now)) {
        return false;
    }
    return slotsTimeOverlap(apptSlot, targetSlot);
}

function findStudentConflictFromList(activeAppointments, student, targetSlot, now) {
    for (let i = 0; i < activeAppointments.length; i += 1) {
        if (isStudentConflictMatch(activeAppointments[i], student, targetSlot, now)) {
            return activeAppointments[i];
        }
    }
    return null;
}

function buildEligibleCourseSections(enrolled, facultyId) {
    return enrolled.filter(function (section) {
        return section.facultyId === facultyId;
    }).map(function (section) {
        return {
            id: section.id,
            courseCode: section.courseCode,
            courseName: section.courseName,
            section: section.section
        };
    });
}

function buildConsultationTypes(eligibleCourseSections, offersGeneral) {
    const types = [];
    if (eligibleCourseSections.length) {
        types.push('course-specific');
    }
    if (offersGeneral) {
        types.push('general');
    }
    return types;
}

function isSlotOpenForBooking(slot, currentNow) {
    if (!slot || !clock.isFutureSlot(slot, currentNow)) {
        return false;
    }
    return presentation.isRequestOpen(slot, currentNow);
}

function resolveEnrolledSections(student, allSections) {
    if (!student) {
        return [];
    }
    return enrollment.getEnrolledSections(student, allSections);
}

function resolveEligibleAndConflict(slot, enrolled) {
    if (!slot) {
        return { eligibleCourseSections: [], classConflict: null };
    }
    return {
        eligibleCourseSections: buildEligibleCourseSections(enrolled, slot.facultyId),
        classConflict: enrollment.findClassScheduleConflict(slot, enrolled)
    };
}

function resolveBookingEligibilityContext(params) {
    const input = params || {};
    const student = input.student || null;
    const slot = input.slot || null;
    const faculty = input.faculty || null;
    const currentNow = resolveCurrentDate(input.now);
    const slotOpen = isSlotOpenForBooking(slot, currentNow);
    const enrolled = resolveEnrolledSections(student, input.allSections || []);
    const sectionState = resolveEligibleAndConflict(slot, enrolled);
    const offersGeneral = Boolean(faculty && faculty.offersGeneralConsultations === true);
    const activeAppointments = input.activeAppointments || [];

    return {
        student: student,
        slot: slot,
        currentNow: currentNow,
        slotOpen: slotOpen,
        sectionState: sectionState,
        offersGeneral: offersGeneral,
        holder: findActiveSlotHolderFromList(activeAppointments, slot, currentNow),
        studentConflict: findStudentConflictFromList(activeAppointments, student, slot, currentNow)
    };
}

function buildBookingEligibilityResult(context) {
    const sectionState = context.sectionState;
    return {
        available: context.slotOpen && context.holder == null,
        slotOpen: context.slotOpen,
        holder: context.holder,
        studentConflict: context.studentConflict,
        isTermFaculty: sectionState.eligibleCourseSections.length > 0,
        offersGeneral: context.offersGeneral,
        classConflict: sectionState.classConflict,
        consultationTypes: buildConsultationTypes(sectionState.eligibleCourseSections, context.offersGeneral),
        eligibleCourseSections: sectionState.eligibleCourseSections
    };
}

function evaluateBookingEligibility(params) {
    return buildBookingEligibilityResult(resolveBookingEligibilityContext(params));
}

module.exports = {
    declineExpiredAppointments: declineExpiredAppointments,
    findAppointments: findAppointments,
    findStudentAppointments: findStudentAppointments,
    findStudentAppointment: findStudentAppointment,
    findFacultyAppointment: findFacultyAppointment,
    evaluateBookingEligibility: evaluateBookingEligibility
};
