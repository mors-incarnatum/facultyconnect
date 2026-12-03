const { randomUUID } = require('node:crypto');
const db = require('../config/db.js');
const CourseSection = require('../models/CourseSectionModel.js');
const Student = require('../models/StudentModel.js');
const Slot = require('../models/SlotModel.js');
const Appointment = require('../models/AppointmentModel.js');
const FacultySyncTransaction = require('./facultySyncTransaction.js');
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

function indexSectionsByKey(sections) {
    const byKey = new Map();
    sections.forEach(function (sec) {
        byKey.set(sectionKey(sec.courseCode, sec.section), sec);
    });
    return byKey;
}

function indexSectionsById(sections) {
    const byId = new Map();
    sections.forEach(function (sec) {
        byId.set(sec.id, sec);
    });
    return byId;
}

function indexSlotsById(slots) {
    const byId = new Map();
    slots.forEach(function (slot) {
        byId.set(slot.id, slot);
    });
    return byId;
}

function isOwnedByOtherFaculty(sectionDoc, facultyId) {
    if (!sectionDoc || !sectionDoc.facultyId) {
        return false;
    }
    return sectionDoc.facultyId !== facultyId;
}

function failureResult(status, error, extra) {
    return Object.assign({ ok: false, status: status, error: error }, extra);
}

function withSectionId(doc) {
    return Object.assign({}, doc, { id: 'sec-' + randomUUID() });
}

async function createCourseSectionWithRetry(doc, session) {
    if (session) {
        // A duplicate key aborts the transaction, so retrying the insert on this session cannot succeed.
        return await db.insertOne(CourseSection, withSectionId(doc), { session: session });
    }
    for (let attempt = 0; attempt < MAX_ID_RETRIES; attempt += 1) {
        try {
            return await db.insertOne(CourseSection, withSectionId(doc));
        } catch (err) {
            if (isDuplicateKey(err, 'id') && attempt + 1 < MAX_ID_RETRIES) {
                continue;
            }
            throw err;
        }
    }
    return null;
}

function findOtherFacultyConflict(classes, byKey, facultyId) {
    for (let i = 0; i < classes.length; i += 1) {
        const row = classPolicy.normalizeClassRow(classes[i]);
        const match = byKey.get(sectionKey(row.courseCode, row.section));
        if (isOwnedByOtherFaculty(match, facultyId)) {
            return `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.`;
        }
    }
    return '';
}

function resolveOptionValue(options, key, fallback) {
    if (options && options[key]) {
        return options[key];
    }
    return fallback;
}

/*
    checks whether any submitted (courseCode, section) in a faculty class list
    is already owned by a different faculty member in the same term
*/
async function checkFacultyClassConflicts(options) {
    const facultyId = resolveOptionValue(options, 'facultyId', '');
    const term = resolveOptionValue(options, 'term', classPolicy.CURRENT_TERM);
    const classes = arrayOrEmpty(options && options.classes);
    if (!classes.length) {
        return { ok: true };
    }

    const existingSections = await db.findMany(CourseSection, { term: term }, 'id courseCode section facultyId -_id', { lean: true });
    const byKey = indexSectionsByKey(existingSections);
    const conflictMessage = findOtherFacultyConflict(classes, byKey, facultyId);
    if (conflictMessage) {
        return failureResult(409, conflictMessage);
    }
    return { ok: true };
}

function dedupeSectionIds(rawSectionIds) {
    const dedupedIds = [];
    const seenIds = new Set();
    rawSectionIds.forEach(function (rawId) {
        const id = String(rawId || '').trim();
        if (id && !seenIds.has(id)) {
            seenIds.add(id);
            dedupedIds.push(id);
        }
    });
    return dedupedIds;
}

function validateStudentSectionSelections(dedupedIds, byId, previousSet) {
    const selectedDocs = [];
    for (let i = 0; i < dedupedIds.length; i += 1) {
        const id = dedupedIds[i];
        const sec = byId.get(id);
        if (!sec) {
            const msg = 'One or more selected course sections are no longer available. Refresh the catalog and try again.';
            return failureResult(409, msg, { code: 'section_unavailable', fieldErrors: { sectionIds: msg } });
        }
        if (!sec.facultyId && !previousSet.has(id)) {
            const msg = `${sec.courseCode} (${sec.section}) no longer has an assigned faculty member. Refresh the catalog and choose another section.`;
            return failureResult(409, msg, { code: 'section_unassigned', fieldErrors: { sectionIds: msg } });
        }
        selectedDocs.push(sec);
    }
    const selectionError = classPolicy.validateSelectedSections(selectedDocs);
    if (selectionError) {
        return failureResult(400, selectionError, { code: 'section_conflict', fieldErrors: { sectionIds: selectionError } });
    }
    return { ok: true, selectedDocs: selectedDocs };
}

async function resolvePreservedHistoricalIds(previousIds, byId, term, readOptions) {
    const nonActiveCandidates = previousIds.filter(function (id) {
        return Boolean(id) && !byId.has(id);
    });
    if (!nonActiveCandidates.length) {
        return [];
    }
    const historicalDocs = await db.findMany(
        CourseSection,
        { id: { $in: nonActiveCandidates }, term: { $ne: term } },
        'id -_id',
        readOptions
    );
    const historicalSet = new Set(historicalDocs.map(function (doc) { return doc.id; }));
    return nonActiveCandidates.filter(function (id) {
        return historicalSet.has(id);
    });
}

function planStudentSectionRemovals(previousIds, nextIdSet, byId) {
    const removedActiveIds = [];
    const orphanedUnassignedIds = [];
    previousIds.forEach(function (oldId) {
        const oldSection = byId.get(oldId);
        if (!oldSection || nextIdSet.has(oldId)) {
            return;
        }
        removedActiveIds.push(oldId);
        if (!oldSection.facultyId) {
            orphanedUnassignedIds.push(oldId);
        }
    });
    return {
        removedActiveIds: removedActiveIds,
        orphanedUnassignedIds: orphanedUnassignedIds
    };
}

function collectHeldSectionIds(students, targetSet) {
    const heldSet = new Set();
    students.forEach(function (student) {
        if (!Array.isArray(student.enrolledSectionIds)) {
            return;
        }
        student.enrolledSectionIds.forEach(function (id) {
            if (!targetSet || targetSet.has(id)) {
                heldSet.add(id);
            }
        });
    });
    return heldSet;
}

async function applyOrphanedSectionCleanup(orphanedIds, studentId, readOptions) {
    if (!orphanedIds.length) {
        return;
    }
    const otherHolders = await db.findMany(
        Student,
        { id: { $ne: studentId }, enrolledSectionIds: { $in: orphanedIds } },
        'enrolledSectionIds -_id',
        readOptions
    );
    const heldSet = collectHeldSectionIds(otherHolders, new Set(orphanedIds));
    const toDelete = orphanedIds.filter(function (id) {
        return !heldSet.has(id);
    });
    if (toDelete.length) {
        await db.deleteMany(CourseSection, { id: { $in: toDelete }, facultyId: '' }, { session: readOptions.session });
    }
}

function buildDroppedBookingWarnings(futureAppts, removedActiveIds, byId) {
    if (!removedActiveIds.length || !futureAppts.length) {
        return [];
    }
    const removedSet = new Set(removedActiveIds);
    const countBySection = new Map();
    futureAppts.forEach(function (appt) {
        if (appt.consultationType === 'course-specific' && removedSet.has(appt.courseSectionId)) {
            countBySection.set(appt.courseSectionId, (countBySection.get(appt.courseSectionId) || 0) + 1);
        }
    });
    const warnings = [];
    countBySection.forEach(function (count, secId) {
        const sec = byId.get(secId);
        if (sec) {
            warnings.push({
                sectionId: sec.id,
                courseCode: sec.courseCode,
                section: sec.section,
                appointmentCount: count
            });
        }
    });
    return warnings;
}

function buildOverlappingAppointmentWarnings(futureAppts, slotById, selectedDocs) {
    const warnings = [];
    futureAppts.forEach(function (appt) {
        const slot = slotById.get(appt.slotId);
        const conflict = enrollment.findClassScheduleConflict(slot, selectedDocs);
        if (conflict) {
            warnings.push({
                sectionId: conflict.id,
                courseCode: conflict.courseCode,
                section: conflict.section,
                appointmentId: appt.id,
                date: slot.date,
                start: slot.start,
                end: slot.end
            });
        }
    });
    return warnings;
}

async function computeStudentEnrollmentWarnings(studentId, { removedActiveIds, selectedDocs, byId }, readOptions) {
    const empty = { droppedWithBookings: [], overlappingAppointments: [] };
    if (!studentId) {
        return empty;
    }
    const activeAppts = await db.findMany(
        Appointment,
        { studentId: studentId, status: { $in: appointmentPolicy.ACTIVE } },
        '-_id -__v',
        readOptions
    );
    if (!activeAppts.length) {
        return empty;
    }
    const slotIds = Array.from(new Set(activeAppts.map(function (a) { return a.slotId; })));
    const slots = await db.findMany(Slot, { id: { $in: slotIds } }, '-_id -__v', readOptions);
    const slotById = indexSlotsById(slots);
    const now = new Date();
    const isActiveFutureAppointment = function (appt) {
        const slot = slotById.get(appt.slotId);
        if (!slot) {
            return false;
        }
        if (!clock.isFutureSlot(slot, now)) {
            return false;
        }
        return !presentation.shouldAutoDecline(appt, slot, now);
    };
    const futureAppts = activeAppts.filter(isActiveFutureAppointment);
    return {
        droppedWithBookings: buildDroppedBookingWarnings(futureAppts, removedActiveIds, byId),
        overlappingAppointments: buildOverlappingAppointmentWarnings(futureAppts, slotById, selectedDocs)
    };
}

function arrayOrEmpty(value) {
    if (Array.isArray(value)) {
        return value;
    }
    return [];
}

/*
    synchronizes a student's selected CourseSection IDs for the active term,
    preserving historical non-active-term enrollments, cleaning up orphaned
    unassigned sections, and returning non-blocking active-appointment warnings
*/
async function syncStudentSelectedSections(options) {
    const selection = options || {};
    const studentId = selection.studentId;
    const term = selection.term || classPolicy.CURRENT_TERM;
    const rawSectionIds = arrayOrEmpty(selection.sectionIds);
    const previousIds = arrayOrEmpty(selection.previousSectionIds);
    const readOptions = { lean: true, session: selection.session };

    const dedupedIds = dedupeSectionIds(rawSectionIds);
    if (dedupedIds.length > classPolicy.MAX_CLASS_ROWS) {
        const limitMsg = `You can enroll in at most ${classPolicy.MAX_CLASS_ROWS} course sections per term.`;
        return failureResult(400, limitMsg, { fieldErrors: { sectionIds: limitMsg } });
    }

    const allTermSections = await db.findMany(CourseSection, { term: term }, '-_id -__v', readOptions);
    const byId = indexSectionsById(allTermSections);
    const selectionCheck = validateStudentSectionSelections(dedupedIds, byId, new Set(previousIds));
    if (!selectionCheck.ok) {
        return selectionCheck;
    }

    const preservedHistoricalIds = await resolvePreservedHistoricalIds(previousIds, byId, term, readOptions);
    const nextSectionIds = preservedHistoricalIds.concat(dedupedIds);
    const removalPlan = planStudentSectionRemovals(previousIds, new Set(nextSectionIds), byId);

    const warnings = await computeStudentEnrollmentWarnings(studentId, {
        removedActiveIds: removalPlan.removedActiveIds,
        selectedDocs: selectionCheck.selectedDocs,
        byId: byId
    }, readOptions);
    await applyOrphanedSectionCleanup(removalPlan.orphanedUnassignedIds, studentId, readOptions);

    return {
        ok: true,
        sectionIds: nextSectionIds,
        enrolledSections: selectionCheck.selectedDocs,
        warnings: warnings
    };
}

function indexOwnedSectionsById(allTermSections, facultyId) {
    const ownedById = new Map();
    allTermSections.forEach(function (sec) {
        if (sec.facultyId === facultyId) {
            ownedById.set(sec.id, sec);
        }
    });
    return ownedById;
}

function buildPendingCandidateSection(row, meetings, context) {
    return {
        id: '__pending_' + context.index,
        term: context.term,
        courseCode: row.courseCode,
        courseName: row.courseName || row.courseCode,
        section: row.section,
        facultyId: context.facultyId,
        meetings: meetings
    };
}

function recordPlannedSectionOp(options) {
    const existing = options.existing;
    const row = options.row;
    const meetings = options.meetings;
    const context = options.context;
    const state = options.state;
    if (existing) {
        if (existing.facultyId === context.facultyId) {
            state.keptOwnedIds.add(existing.id);
        }
        state.candidateSections.push(Object.assign({}, existing, { facultyId: context.facultyId, meetings: meetings }));
        state.plannedOps.push({ type: 'update', existing: existing, row: row, meetings: meetings });
        return;
    }
    state.candidateSections.push(buildPendingCandidateSection(row, meetings, context));
    state.plannedOps.push({ type: 'create', row: row, meetings: meetings });
}

function collectDroppedOwnedSections(ownedById, keptOwnedIds) {
    const droppedOwnedSections = [];
    ownedById.forEach(function (sec) {
        if (!keptOwnedIds.has(sec.id)) {
            droppedOwnedSections.push(sec);
        }
    });
    return droppedOwnedSections;
}

function planFacultyClassOperations(normalizedRows, byKey, ownedById, context) {
    const state = {
        candidateSections: [],
        keptOwnedIds: new Set(),
        plannedOps: []
    };

    for (let i = 0; i < normalizedRows.length; i += 1) {
        const row = normalizedRows[i];
        const existing = byKey.get(sectionKey(row.courseCode, row.section));
        if (isOwnedByOtherFaculty(existing, context.facultyId)) {
            const msg = `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.`;
            return failureResult(409, msg, { fieldErrors: { classes: msg } });
        }
        const meetings = classPolicy.buildMeetingsFromClassRow(row);
        recordPlannedSectionOp({
            existing: existing,
            row: row,
            meetings: meetings,
            context: {
                index: i,
                term: context.term,
                facultyId: context.facultyId
            },
            state: state
        });
    }

    return {
        ok: true,
        candidateSections: state.candidateSections,
        plannedOps: state.plannedOps,
        droppedOwnedSections: collectDroppedOwnedSections(ownedById, state.keptOwnedIds)
    };
}

async function validateFacultySlotConflicts(facultyId, candidateSections, now, readOptions) {
    const facultySlots = await db.findMany(Slot, { facultyId: facultyId }, '-_id -__v', readOptions);
    for (let i = 0; i < facultySlots.length; i += 1) {
        const slot = facultySlots[i];
        if (!clock.isFutureSlot(slot, now)) {
            continue;
        }
        const conflict = enrollment.findClassScheduleConflict(slot, candidateSections);
        if (conflict) {
            const msg = `${conflict.courseCode} (${conflict.section}) overlaps with your consultation slot on ${slot.date} (${slot.start}–${slot.end}).`;
            return failureResult(409, msg, { fieldErrors: { classes: msg } });
        }
    }
    return { ok: true };
}

function collectSectionsNeedingStudentCheck(plannedOps) {
    const items = [];
    plannedOps.forEach(function (op) {
        if (op.type !== 'update') {
            return;
        }
        const wasUnassigned = !op.existing.facultyId;
        const scheduleChanged = !meetingsEqual(op.existing.meetings, op.meetings);
        if (wasUnassigned || scheduleChanged) {
            items.push({ existing: op.existing, meetings: op.meetings });
        }
    });
    return items;
}

function indexStudentsBySectionId(students, checkIdSet) {
    const map = new Map();
    students.forEach(function (student) {
        const ids = arrayOrEmpty(student.enrolledSectionIds);
        ids.forEach(function (id) {
            if (!checkIdSet.has(id)) {
                return;
            }
            if (!map.has(id)) {
                map.set(id, []);
            }
            map.get(id).push(student);
        });
    });
    return map;
}

function buildStudentOtherSections(student, excludedSectionId, termById) {
    const otherSections = [];
    const ids = arrayOrEmpty(student.enrolledSectionIds);
    ids.forEach(function (id) {
        if (id === excludedSectionId) {
            return;
        }
        const other = termById.get(id);
        if (other) {
            otherSections.push(other);
        }
    });
    return otherSections;
}

function findEnrolledStudentConflict(item, enrolledStudents, termById) {
    const updatedCandidate = Object.assign({}, item.existing, { meetings: item.meetings });
    for (let i = 0; i < enrolledStudents.length; i += 1) {
        const otherSections = buildStudentOtherSections(enrolledStudents[i], item.existing.id, termById);
        const conflict = classPolicy.findClassScheduleConflict(updatedCandidate, otherSections);
        if (conflict) {
            return `${item.existing.courseCode} (${item.existing.section}) schedule change conflicts with an enrolled student's existing class schedule (${conflict.courseCode} ${conflict.section}).`;
        }
    }
    return '';
}

async function validateEnrolledStudentConflicts(plannedOps, allTermSections, readOptions) {
    const sectionsNeedingCheck = collectSectionsNeedingStudentCheck(plannedOps);
    if (!sectionsNeedingCheck.length) {
        return { ok: true };
    }
    const termById = indexSectionsById(allTermSections);
    const checkIds = sectionsNeedingCheck.map(function (item) { return item.existing.id; });
    const enrolledStudents = await db.findMany(
        Student,
        { enrolledSectionIds: { $in: checkIds } },
        'id enrolledSectionIds -_id',
        readOptions
    );
    const studentsBySection = indexStudentsBySectionId(enrolledStudents, new Set(checkIds));

    for (let i = 0; i < sectionsNeedingCheck.length; i += 1) {
        const item = sectionsNeedingCheck[i];
        const msg = findEnrolledStudentConflict(item, studentsBySection.get(item.existing.id) || [], termById);
        if (msg) {
            return failureResult(409, msg, { fieldErrors: { classes: msg } });
        }
    }
    return { ok: true };
}

function isFutureActiveAppointment(appt, slot, now) {
    if (!slot || !clock.isFutureSlot(slot, now)) {
        return false;
    }
    return !presentation.shouldAutoDecline(appt, slot, now);
}

async function validateDroppedSectionBookings(droppedOwnedSections, ownedById, now, readOptions) {
    if (!droppedOwnedSections.length) {
        return { ok: true };
    }
    const droppedIds = droppedOwnedSections.map(function (sec) { return sec.id; });
    const activeSectionAppts = await db.findMany(
        Appointment,
        { courseSectionId: { $in: droppedIds }, status: { $in: appointmentPolicy.ACTIVE } },
        '-_id -__v',
        readOptions
    );
    if (!activeSectionAppts.length) {
        return { ok: true };
    }
    const apptSlotIds = Array.from(new Set(activeSectionAppts.map(function (a) { return a.slotId; })));
    const apptSlots = await db.findMany(Slot, { id: { $in: apptSlotIds } }, '-_id -__v', readOptions);
    const apptSlotById = indexSlotsById(apptSlots);

    for (let i = 0; i < activeSectionAppts.length; i += 1) {
        const appt = activeSectionAppts[i];
        if (isFutureActiveAppointment(appt, apptSlotById.get(appt.slotId), now)) {
            const sec = ownedById.get(appt.courseSectionId);
            let label = appt.courseSectionId;
            if (sec) {
                label = `${sec.courseCode} (${sec.section})`;
            }
            const msg = `Active consultations for ${label} must be resolved before removing the section.`;
            return failureResult(409, msg, { fieldErrors: { classes: msg } });
        }
    }
    return { ok: true };
}

async function validateFacultySyncPlan(plan, { allTermSections, ownedById, facultyId }, readOptions) {
    const now = new Date();
    const slotCheck = await validateFacultySlotConflicts(facultyId, plan.candidateSections, now, readOptions);
    if (!slotCheck.ok) {
        return slotCheck;
    }
    const studentCheck = await validateEnrolledStudentConflicts(plan.plannedOps, allTermSections, readOptions);
    if (!studentCheck.ok) {
        return studentCheck;
    }
    return await validateDroppedSectionBookings(plan.droppedOwnedSections, ownedById, now, readOptions);
}

async function findHeldSectionIdSet(droppedOwnedSections, readOptions) {
    if (!droppedOwnedSections.length) {
        return new Set();
    }
    const droppedIds = droppedOwnedSections.map(function (sec) { return sec.id; });
    const holders = await db.findMany(
        Student,
        { enrolledSectionIds: { $in: droppedIds } },
        'enrolledSectionIds -_id',
        readOptions
    );
    return collectHeldSectionIds(holders, new Set(droppedIds));
}

async function applyPlannedOp(tx, op, { facultyId, term, session }) {
    if (op.type === 'update') {
        await tx.updateSection(op.existing, { facultyId: facultyId, meetings: op.meetings });
        return;
    }
    await tx.createSection(function () {
        return createCourseSectionWithRetry({
            term: term,
            courseCode: op.row.courseCode,
            courseName: op.row.courseName || op.row.courseCode,
            section: op.row.section,
            facultyId: facultyId,
            meetings: op.meetings
        }, session);
    });
}

function isCreateDuplicateSectionError(currentOp, err) {
    if (!currentOp || currentOp.type !== 'create') {
        return false;
    }
    return isDuplicateKeyOnFields(err, ['term', 'courseCode', 'section']);
}

async function handleFacultySyncError(tx, currentOp, err) {
    if (!tx.session) {
        await tx.rollback();
    }
    if (!isCreateDuplicateSectionError(currentOp, err)) {
        throw err;
    }
    const msg = `${currentOp.row.courseCode} (${currentOp.row.section}) is already assigned to another faculty member for this term.`;
    const conflict = failureResult(409, msg, { fieldErrors: { classes: msg } });
    if (tx.session) {
        err.facultySectionConflict = conflict;
        throw err;
    }
    return conflict;
}

async function applyFacultySyncPlan(plan, facultyId, term, readOptions) {
    const session = readOptions.session;
    const heldSet = await findHeldSectionIdSet(plan.droppedOwnedSections, readOptions);
    const tx = new FacultySyncTransaction(undefined, session);
    const context = { facultyId: facultyId, term: term, session: session };
    let currentOp = null;

    try {
        for (let i = 0; i < plan.plannedOps.length; i += 1) {
            currentOp = plan.plannedOps[i];
            await applyPlannedOp(tx, currentOp, context);
        }
        currentOp = null;
        for (let i = 0; i < plan.droppedOwnedSections.length; i += 1) {
            const sec = plan.droppedOwnedSections[i];
            await tx.releaseSection(sec, heldSet.has(sec.id));
        }
        const snapshot = tx.commit();
        return {
            ok: true,
            createdSectionIds: snapshot.createdSectionIds,
            updatedSnapshots: snapshot.updatedSnapshots,
            deletedSnapshots: snapshot.deletedSnapshots
        };
    } catch (err) {
        return await handleFacultySyncError(tx, currentOp, err);
    }
}

/*
    synchronizes a faculty member's taught CourseSection records for the active term,
    pre-validating all schedule, ownership, slot, enrolled-student, and active-booking
    conflicts before performing any database writes
*/
async function syncFacultyClasses(options) {
    const facultyId = options.facultyId;
    const term = options.term || classPolicy.CURRENT_TERM;
    const readOptions = { lean: true, session: options.session };
    const normalizedRows = arrayOrEmpty(options.classes).map(classPolicy.normalizeClassRow);
    const validationError = classPolicy.validateClassRows(normalizedRows);
    if (validationError) {
        return failureResult(400, validationError, { fieldErrors: { classes: validationError } });
    }

    const allTermSections = await db.findMany(CourseSection, { term: term }, '-_id -__v', readOptions);
    const byKey = indexSectionsByKey(allTermSections);
    const ownedById = indexOwnedSectionsById(allTermSections, facultyId);
    const plan = planFacultyClassOperations(normalizedRows, byKey, ownedById, {
        facultyId: facultyId,
        term: term
    });
    if (!plan.ok) {
        return plan;
    }

    const validation = await validateFacultySyncPlan(plan, {
        allTermSections: allTermSections,
        ownedById: ownedById,
        facultyId: facultyId
    }, readOptions);
    if (!validation.ok) {
        return validation;
    }
    return await applyFacultySyncPlan(plan, facultyId, term, readOptions);
}

/*
    reverts CourseSection writes performed by syncFacultyClasses if a subsequent
    account creation step fails
*/
async function rollbackFacultySync(options) {
    await FacultySyncTransaction.fromSnapshot(options).rollback();
}

module.exports = {
    checkFacultyClassConflicts: checkFacultyClassConflicts,
    syncStudentSelectedSections: syncStudentSelectedSections,
    syncFacultyClasses: syncFacultyClasses,
    rollbackFacultySync: rollbackFacultySync
};
