const { randomUUID } = require('node:crypto');
const db = require('../config/db.js');
const CourseSection = require('../models/CourseSectionModel.js');
const Student = require('../models/StudentModel.js');
const Slot = require('../models/SlotModel.js');
const Appointment = require('../models/AppointmentModel.js');
const { isDuplicateKey, isDuplicateKeyOnFields } = require('../utils/mongoErrors.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');
const appointmentPolicy = require('../../shared/appointmentPolicy.mjs');
const clock = require('../utils/clock.js');
const presentation = require('../utils/presentation.js');
const enrollment = require('../utils/enrollment.js');

const MAX_ID_RETRIES = 3;

function sectionKey(courseCode, section) {
    return String(courseCode || '').trim().toUpperCase() + '::' + String(section || '').trim().toUpperCase();
}

function meetingsEqual(a, b) {
    return JSON.stringify(a || []) === JSON.stringify(b || []);
}

async function createCourseSectionWithRetry(doc) {
    for (let attempt = 0; attempt < MAX_ID_RETRIES; attempt += 1) {
        try {
            return await db.insertOne(CourseSection, Object.assign({}, doc, {
                id: 'sec-' + randomUUID()
            }));
        } catch (err) {
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) {
                continue;
            }
            throw err;
        }
    }
    return null;
}

/*
    checks whether any submitted (courseCode, section) in a faculty class list
    is already owned by a different faculty member in the same term
*/
async function checkFacultyClassConflicts(options) {
    const facultyId = (options && options.facultyId) || '';
    const term = (options && options.term) || classPolicy.CURRENT_TERM;
    const classes = Array.isArray(options && options.classes) ? options.classes : [];
    if (!classes.length) {
        return { ok: true };
    }

    const existingSections = await db.findMany(CourseSection, { term: term }, 'id courseCode section facultyId -_id', { lean: true });
    const byKey = new Map();
    for (let i = 0; i < existingSections.length; i += 1) {
        const sec = existingSections[i];
        byKey.set(sectionKey(sec.courseCode, sec.section), sec);
    }

    for (let i = 0; i < classes.length; i += 1) {
        const row = classPolicy.normalizeClassRow(classes[i]);
        const match = byKey.get(sectionKey(row.courseCode, row.section));
        if (match && match.facultyId && match.facultyId !== facultyId) {
            return {
                ok: false,
                status: 409,
                error: `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.`
            };
        }
    }
    return { ok: true };
}

/*
    synchronizes a student's selected CourseSection IDs for the active term,
    preserving historical non-active-term enrollments, cleaning up orphaned
    unassigned sections, and returning non-blocking active-appointment warnings
*/
async function syncStudentSelectedSections(options) {
    const studentId = options && options.studentId;
    const term = (options && options.term) || classPolicy.CURRENT_TERM;
    const rawSectionIds = Array.isArray(options && options.sectionIds) ? options.sectionIds : [];
    const previousIds = Array.isArray(options && options.previousSectionIds) ? options.previousSectionIds : [];

    const dedupedIds = [];
    const seenIds = new Set();
    for (let i = 0; i < rawSectionIds.length; i += 1) {
        const id = String(rawSectionIds[i] || '').trim();
        if (id && !seenIds.has(id)) {
            seenIds.add(id);
            dedupedIds.push(id);
        }
    }

    if (dedupedIds.length > classPolicy.MAX_CLASS_ROWS) {
        const limitMsg = `You can enroll in at most ${classPolicy.MAX_CLASS_ROWS} course sections per term.`;
        return {
            ok: false,
            status: 400,
            error: limitMsg,
            fieldErrors: { sectionIds: limitMsg }
        };
    }

    const allTermSections = await db.findMany(CourseSection, { term: term }, '-_id -__v', { lean: true });
    const byId = new Map();
    for (let i = 0; i < allTermSections.length; i += 1) {
        byId.set(allTermSections[i].id, allTermSections[i]);
    }

    const previousSet = new Set(previousIds);
    const selectedDocs = [];
    for (let i = 0; i < dedupedIds.length; i += 1) {
        const id = dedupedIds[i];
        const sec = byId.get(id);
        if (!sec) {
            const msg = 'One or more selected course sections are no longer available. Refresh the catalog and try again.';
            return {
                ok: false,
                status: 409,
                code: 'section_unavailable',
                error: msg,
                fieldErrors: { sectionIds: msg }
            };
        }
        if (!sec.facultyId && !previousSet.has(id)) {
            const msg = `${sec.courseCode} (${sec.section}) no longer has an assigned faculty member. Refresh the catalog and choose another section.`;
            return {
                ok: false,
                status: 409,
                code: 'section_unassigned',
                error: msg,
                fieldErrors: { sectionIds: msg }
            };
        }
        selectedDocs.push(sec);
    }

    const selectionError = classPolicy.validateSelectedSections(selectedDocs);
    if (selectionError) {
        return {
            ok: false,
            status: 400,
            code: 'section_conflict',
            error: selectionError,
            fieldErrors: { sectionIds: selectionError }
        };
    }

    // Preserve any non-active-term section IDs so historical enrollments are not wiped
    const nonActiveCandidates = previousIds.filter(function (id) { return id && !byId.has(id); });
    const preservedHistoricalIds = [];
    if (nonActiveCandidates.length) {
        const historicalDocs = await db.findMany(
            CourseSection,
            { id: { $in: nonActiveCandidates }, term: { $ne: term } },
            'id -_id',
            { lean: true }
        );
        const historicalSet = new Set(historicalDocs.map(function (doc) { return doc.id; }));
        for (let i = 0; i < nonActiveCandidates.length; i += 1) {
            if (historicalSet.has(nonActiveCandidates[i])) {
                preservedHistoricalIds.push(nonActiveCandidates[i]);
            }
        }
    }

    const nextSectionIds = preservedHistoricalIds.concat(dedupedIds);
    const nextIdSet = new Set(nextSectionIds);

    // Clean up orphaned unassigned active-term sections no longer held by any student
    const removedActiveIds = [];
    for (let i = 0; i < previousIds.length; i += 1) {
        const oldId = previousIds[i];
        const oldSection = byId.get(oldId);
        if (!oldSection || nextIdSet.has(oldId)) {
            continue;
        }
        removedActiveIds.push(oldId);
        if (!oldSection.facultyId) {
            const otherHolder = await db.findOne(
                Student,
                { id: { $ne: studentId }, enrolledSectionIds: oldId },
                'id -_id',
                { lean: true }
            );
            if (!otherHolder) {
                await db.deleteOne(CourseSection, { id: oldId, facultyId: '' });
            }
        }
    }

    // Compute non-blocking warnings for active future appointments
    const droppedWithBookings = [];
    const overlappingAppointments = [];
    if (studentId) {
        const activeAppts = await db.findMany(
            Appointment,
            { studentId: studentId, status: { $in: appointmentPolicy.ACTIVE } },
            '-_id -__v',
            { lean: true }
        );
        if (activeAppts.length) {
            const slotIds = Array.from(new Set(activeAppts.map(function (a) { return a.slotId; })));
            const slots = await db.findMany(Slot, { id: { $in: slotIds } }, '-_id -__v', { lean: true });
            const slotById = new Map();
            for (let i = 0; i < slots.length; i += 1) {
                slotById.set(slots[i].id, slots[i]);
            }

            const now = new Date();
            const futureAppts = activeAppts.filter(function (appt) {
                const slot = slotById.get(appt.slotId);
                return slot && clock.isFutureSlot(slot, now) && !presentation.shouldAutoDecline(appt, slot, now);
            });

            if (removedActiveIds.length && futureAppts.length) {
                const removedSet = new Set(removedActiveIds);
                const countBySection = new Map();
                for (let i = 0; i < futureAppts.length; i += 1) {
                    const appt = futureAppts[i];
                    if (appt.consultationType === 'course-specific' && removedSet.has(appt.courseSectionId)) {
                        countBySection.set(appt.courseSectionId, (countBySection.get(appt.courseSectionId) || 0) + 1);
                    }
                }
                countBySection.forEach(function (count, secId) {
                    const sec = byId.get(secId);
                    if (sec) {
                        droppedWithBookings.push({
                            sectionId: sec.id,
                            courseCode: sec.courseCode,
                            section: sec.section,
                            appointmentCount: count
                        });
                    }
                });
            }

            for (let i = 0; i < futureAppts.length; i += 1) {
                const appt = futureAppts[i];
                const slot = slotById.get(appt.slotId);
                const conflict = enrollment.findClassScheduleConflict(slot, selectedDocs);
                if (conflict) {
                    overlappingAppointments.push({
                        sectionId: conflict.id,
                        courseCode: conflict.courseCode,
                        section: conflict.section,
                        appointmentId: appt.id,
                        date: slot.date,
                        start: slot.start,
                        end: slot.end
                    });
                }
            }
        }
    }

    return {
        ok: true,
        sectionIds: nextSectionIds,
        enrolledSections: selectedDocs,
        warnings: {
            droppedWithBookings: droppedWithBookings,
            overlappingAppointments: overlappingAppointments
        }
    };
}

/*
    synchronizes a faculty member's taught CourseSection records for the active term,
    pre-validating all schedule, ownership, slot, enrolled-student, and active-booking
    conflicts before performing any database writes
*/
async function syncFacultyClasses(options) {
    const facultyId = options.facultyId;
    const term = options.term || classPolicy.CURRENT_TERM;
    const rawClasses = Array.isArray(options.classes) ? options.classes : [];

    const normalizedRows = rawClasses.map(classPolicy.normalizeClassRow);
    const validationError = classPolicy.validateClassRows(normalizedRows);
    if (validationError) {
        return {
            ok: false,
            status: 400,
            error: validationError,
            fieldErrors: { classes: validationError }
        };
    }

    const allTermSections = await db.findMany(CourseSection, { term: term }, '-_id -__v', { lean: true });
    const byKey = new Map();
    const ownedById = new Map();
    for (let i = 0; i < allTermSections.length; i += 1) {
        const sec = allTermSections[i];
        byKey.set(sectionKey(sec.courseCode, sec.section), sec);
        if (sec.facultyId === facultyId) {
            ownedById.set(sec.id, sec);
        }
    }

    // 1 & 2. Ownership check + build candidate sections for pre-validation
    const candidateSections = [];
    const keptOwnedIds = new Set();
    const plannedOps = [];

    for (let i = 0; i < normalizedRows.length; i += 1) {
        const row = normalizedRows[i];
        const key = sectionKey(row.courseCode, row.section);
        const existing = byKey.get(key);
        const meetings = classPolicy.buildMeetingsFromClassRow(row);

        if (existing && existing.facultyId && existing.facultyId !== facultyId) {
            const msg = `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.`;
            return {
                ok: false,
                status: 409,
                error: msg,
                fieldErrors: { classes: msg }
            };
        }

        if (existing) {
            if (existing.facultyId === facultyId) {
                keptOwnedIds.add(existing.id);
            }
            candidateSections.push(Object.assign({}, existing, { facultyId: facultyId, meetings: meetings }));
            plannedOps.push({ type: 'update', existing: existing, row: row, meetings: meetings });
        } else {
            candidateSections.push({
                id: '__pending_' + i,
                term: term,
                courseCode: row.courseCode,
                courseName: row.courseName || row.courseCode,
                section: row.section,
                facultyId: facultyId,
                meetings: meetings
            });
            plannedOps.push({ type: 'create', row: row, meetings: meetings });
        }
    }

    // 3. Faculty future Slot overlap check
    const now = new Date();
    const facultySlots = await db.findMany(Slot, { facultyId: facultyId }, '-_id -__v', { lean: true });
    for (let i = 0; i < facultySlots.length; i += 1) {
        const slot = facultySlots[i];
        if (!clock.isFutureSlot(slot, now)) {
            continue;
        }
        const conflict = enrollment.findClassScheduleConflict(slot, candidateSections);
        if (conflict) {
            const msg = `${conflict.courseCode} (${conflict.section}) overlaps with your consultation slot on ${slot.date} (${slot.start}–${slot.end}).`;
            return {
                ok: false,
                status: 409,
                error: msg,
                fieldErrors: { classes: msg }
            };
        }
    }

    // 4. Enrolled-student schedule overlap check for claimed or schedule-changed sections
    const sectionsNeedingStudentCheck = [];
    for (let i = 0; i < plannedOps.length; i += 1) {
        const op = plannedOps[i];
        if (op.type === 'update') {
            const wasUnassigned = !op.existing.facultyId;
            const scheduleChanged = !meetingsEqual(op.existing.meetings, op.meetings);
            if (wasUnassigned || scheduleChanged) {
                sectionsNeedingStudentCheck.push({ existing: op.existing, meetings: op.meetings });
            }
        }
    }

    if (sectionsNeedingStudentCheck.length) {
        const termById = new Map();
        for (let i = 0; i < allTermSections.length; i += 1) {
            termById.set(allTermSections[i].id, allTermSections[i]);
        }

        for (let i = 0; i < sectionsNeedingStudentCheck.length; i += 1) {
            const item = sectionsNeedingStudentCheck[i];
            const enrolledStudents = await db.findMany(
                Student,
                { enrolledSectionIds: item.existing.id },
                'id enrolledSectionIds -_id',
                { lean: true }
            );
            for (let j = 0; j < enrolledStudents.length; j += 1) {
                const student = enrolledStudents[j];
                const otherSections = [];
                const ids = Array.isArray(student.enrolledSectionIds) ? student.enrolledSectionIds : [];
                for (let k = 0; k < ids.length; k += 1) {
                    if (ids[k] === item.existing.id) continue;
                    const other = termById.get(ids[k]);
                    if (other) otherSections.push(other);
                }
                const studentConflict = classPolicy.findClassScheduleConflict(
                    Object.assign({}, item.existing, { meetings: item.meetings }),
                    otherSections
                );
                if (studentConflict) {
                    const msg = `${item.existing.courseCode} (${item.existing.section}) schedule change conflicts with an enrolled student's existing class schedule (${studentConflict.courseCode} ${studentConflict.section}).`;
                    return {
                        ok: false,
                        status: 409,
                        error: msg,
                        fieldErrors: { classes: msg }
                    };
                }
            }
        }
    }

    // 5. Dropped-section active-booking check
    const droppedOwnedSections = [];
    ownedById.forEach(function (sec) {
        if (!keptOwnedIds.has(sec.id)) {
            droppedOwnedSections.push(sec);
        }
    });

    if (droppedOwnedSections.length) {
        const droppedIds = droppedOwnedSections.map(function (s) { return s.id; });
        const activeSectionAppts = await db.findMany(
            Appointment,
            { courseSectionId: { $in: droppedIds }, status: { $in: appointmentPolicy.ACTIVE } },
            '-_id -__v',
            { lean: true }
        );
        if (activeSectionAppts.length) {
            const apptSlotIds = Array.from(new Set(activeSectionAppts.map(function (a) { return a.slotId; })));
            const apptSlots = await db.findMany(Slot, { id: { $in: apptSlotIds } }, '-_id -__v', { lean: true });
            const apptSlotById = new Map();
            for (let i = 0; i < apptSlots.length; i += 1) {
                apptSlotById.set(apptSlots[i].id, apptSlots[i]);
            }

            for (let i = 0; i < activeSectionAppts.length; i += 1) {
                const appt = activeSectionAppts[i];
                const slot = apptSlotById.get(appt.slotId);
                if (slot && clock.isFutureSlot(slot, now) && !presentation.shouldAutoDecline(appt, slot, now)) {
                    const sec = ownedById.get(appt.courseSectionId);
                    const label = sec ? `${sec.courseCode} (${sec.section})` : appt.courseSectionId;
                    const msg = `Active consultations for ${label} must be resolved before removing the section.`;
                    return {
                        ok: false,
                        status: 409,
                        error: msg,
                        fieldErrors: { classes: msg }
                    };
                }
            }
        }
    }

    // All pre-validations passed; perform DB writes and track rollback metadata
    const createdSectionIds = [];
    const updatedSnapshots = [];

    for (let i = 0; i < plannedOps.length; i += 1) {
        const op = plannedOps[i];
        if (op.type === 'update') {
            updatedSnapshots.push({
                id: op.existing.id,
                before: {
                    facultyId: op.existing.facultyId || '',
                    meetings: op.existing.meetings || []
                }
            });
            await db.updateOne(
                CourseSection,
                { id: op.existing.id },
                { $set: { facultyId: facultyId, meetings: op.meetings } }
            );
        } else {
            try {
                const created = await createCourseSectionWithRetry({
                    term: term,
                    courseCode: op.row.courseCode,
                    courseName: op.row.courseName || op.row.courseCode,
                    section: op.row.section,
                    facultyId: facultyId,
                    meetings: op.meetings
                });
                if (created && created.id) {
                    createdSectionIds.push(created.id);
                }
            } catch (err) {
                if (isDuplicateKeyOnFields(err, ['term', 'courseCode', 'section'])) {
                    const msg = `${op.row.courseCode} (${op.row.section}) is already assigned to another faculty member for this term.`;
                    return {
                        ok: false,
                        status: 409,
                        error: msg,
                        fieldErrors: { classes: msg }
                    };
                }
                throw err;
            }
        }
    }

    // Release dropped owned sections (unassign or delete if no student holds them)
    for (let i = 0; i < droppedOwnedSections.length; i += 1) {
        const sec = droppedOwnedSections[i];
        const holder = await db.findOne(Student, { enrolledSectionIds: sec.id }, 'id -_id', { lean: true });
        if (holder) {
            updatedSnapshots.push({
                id: sec.id,
                before: {
                    facultyId: sec.facultyId || '',
                    meetings: sec.meetings || []
                }
            });
            await db.updateOne(CourseSection, { id: sec.id }, { $set: { facultyId: '' } });
        } else {
            await db.deleteOne(CourseSection, { id: sec.id });
        }
    }

    return {
        ok: true,
        createdSectionIds: createdSectionIds,
        updatedSnapshots: updatedSnapshots
    };
}

/*
    reverts CourseSection writes performed by syncFacultyClasses if a subsequent
    account creation step fails
*/
async function rollbackFacultySync(options) {
    const createdSectionIds = Array.isArray(options && options.createdSectionIds) ? options.createdSectionIds : [];
    const updatedSnapshots = Array.isArray(options && options.updatedSnapshots) ? options.updatedSnapshots : [];

    for (let i = 0; i < createdSectionIds.length; i += 1) {
        await db.deleteOne(CourseSection, { id: createdSectionIds[i] });
    }
    for (let i = 0; i < updatedSnapshots.length; i += 1) {
        const snap = updatedSnapshots[i];
        await db.updateOne(
            CourseSection,
            { id: snap.id },
            { $set: { facultyId: snap.before.facultyId, meetings: snap.before.meetings } }
        );
    }
}

module.exports = {
    checkFacultyClassConflicts: checkFacultyClassConflicts,
    syncStudentSelectedSections: syncStudentSelectedSections,
    syncFacultyClasses: syncFacultyClasses,
    rollbackFacultySync: rollbackFacultySync
};
