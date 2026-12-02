const { randomUUID } = require('node:crypto');
const db = require('../config/db.js');
const CourseSection = require('../models/CourseSectionModel.js');
const Student = require('../models/StudentModel.js');
const { isDuplicateKey } = require('../utils/mongoErrors.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');

const MAX_ID_RETRIES = 3;

function sectionKey(courseCode, section) {
    return String(courseCode || '').trim().toUpperCase() + '::' + String(section || '').trim().toUpperCase();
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
    synchronizes a student's self-entered class rows and preserved legacy sections
    against CourseSection records for the active term
*/
async function syncStudentClasses(options) {
    const studentId = options.studentId;
    const term = options.term || classPolicy.CURRENT_TERM;
    const rawClasses = Array.isArray(options.classes) ? options.classes : [];
    const previousIds = Array.isArray(options.previousSectionIds) ? options.previousSectionIds : [];
    const requestedPreserved = Array.isArray(options.preservedSectionIds) ? options.preservedSectionIds : [];

    const previousSet = new Set(previousIds);
    const preservedIds = [];
    const preservedSeen = new Set();
    for (let i = 0; i < requestedPreserved.length; i += 1) {
        const id = String(requestedPreserved[i] || '').trim();
        if (id && previousSet.has(id) && !preservedSeen.has(id)) {
            preservedSeen.add(id);
            preservedIds.push(id);
        }
    }

    const allTermSections = await db.findMany(CourseSection, { term: term }, '-_id -__v', { lean: true });
    const byKey = new Map();
    const byId = new Map();
    for (let i = 0; i < allTermSections.length; i += 1) {
        const sec = allTermSections[i];
        byKey.set(sectionKey(sec.courseCode, sec.section), sec);
        byId.set(sec.id, sec);
    }

    const preservedKeys = new Set();
    const validPreservedIds = [];
    for (let i = 0; i < preservedIds.length; i += 1) {
        const sec = byId.get(preservedIds[i]);
        if (sec) {
            validPreservedIds.push(sec.id);
            preservedKeys.add(sectionKey(sec.courseCode, sec.section));
        }
    }

    const normalizedRows = rawClasses.map(classPolicy.normalizeClassRow);
    for (let i = 0; i < normalizedRows.length; i += 1) {
        const row = normalizedRows[i];
        if (preservedKeys.has(sectionKey(row.courseCode, row.section))) {
            return {
                ok: false,
                status: 400,
                error: `${row.courseCode} (${row.section}) is already in your existing schedule.`,
                fieldErrors: { classes: `${row.courseCode} (${row.section}) is already in your existing schedule.` }
            };
        }
    }
    const preservedSections = validPreservedIds.map(function (id) { return byId.get(id); });
    const scheduleError = classPolicy.validateClassRows(normalizedRows, preservedSections);
    if (scheduleError) {
        return {
            ok: false,
            status: 400,
            error: scheduleError,
            fieldErrors: { classes: scheduleError }
        };
    }

    const nextSectionIds = validPreservedIds.slice();
    const nextIdSet = new Set(nextSectionIds);
    let matchedExistingCount = 0;

    for (let i = 0; i < normalizedRows.length; i += 1) {
        const row = normalizedRows[i];
        const key = sectionKey(row.courseCode, row.section);
        let existing = byKey.get(key);
        const meetings = classPolicy.buildMeetingsFromClassRow(row);

        if (existing) {
            if (!existing.facultyId) {
                const otherHolder = await db.findOne(
                    Student,
                    { id: { $ne: studentId }, enrolledSectionIds: existing.id },
                    'id',
                    { lean: true }
                );
                if (!otherHolder) {
                    await db.updateOne(
                        CourseSection,
                        { id: existing.id, facultyId: '' },
                        {
                            $set: { meetings: meetings },
                            $unset: { days: 1, start: 1, end: 1, campus: 1, room: 1 }
                        }
                    );
                }
            } else {
                matchedExistingCount += 1;
            }
            if (!nextIdSet.has(existing.id)) {
                nextIdSet.add(existing.id);
                nextSectionIds.push(existing.id);
            }
            continue;
        }

        let created = null;
        try {
            created = await createCourseSectionWithRetry({
                term: term,
                courseCode: row.courseCode,
                courseName: row.courseCode,
                section: row.section,
                facultyId: '',
                meetings: meetings
            });
        } catch (err) {
            if (isDuplicateKey(err, 'term') || isDuplicateKey(err, 'courseCode') || isDuplicateKey(err, 'section')) {
                existing = await db.findOne(CourseSection, { term: term, courseCode: row.courseCode, section: row.section }, '-_id -__v', { lean: true });
                if (existing) {
                    if (existing.facultyId) {
                        matchedExistingCount += 1;
                    }
                    if (!nextIdSet.has(existing.id)) {
                        nextIdSet.add(existing.id);
                        nextSectionIds.push(existing.id);
                    }
                    continue;
                }
            }
            throw err;
        }

        if (created) {
            byKey.set(key, created);
            byId.set(created.id, created);
            nextIdSet.add(created.id);
            nextSectionIds.push(created.id);
        }
    }

    for (let i = 0; i < previousIds.length; i += 1) {
        const oldId = previousIds[i];
        if (nextIdSet.has(oldId)) {
            continue;
        }
        const oldSection = byId.get(oldId);
        if (!oldSection || oldSection.facultyId) {
            continue;
        }
        const otherHolder = await db.findOne(
            Student,
            { id: { $ne: studentId }, enrolledSectionIds: oldId },
            'id',
            { lean: true }
        );
        if (!otherHolder) {
            await db.deleteOne(CourseSection, { id: oldId, facultyId: '' });
        }
    }

    return {
        ok: true,
        sectionIds: nextSectionIds,
        matchedExistingCount: matchedExistingCount
    };
}

/*
    synchronizes a faculty member's teaching load and preserved legacy sections
    against CourseSection records for the active term
*/
async function syncFacultyClasses(options) {
    const facultyId = options.facultyId;
    const term = options.term || classPolicy.CURRENT_TERM;
    const rawClasses = Array.isArray(options.classes) ? options.classes : [];
    const requestedPreserved = Array.isArray(options.preservedSectionIds) ? options.preservedSectionIds : [];

    const conflict = await checkFacultyClassConflicts({
        facultyId: facultyId,
        term: term,
        classes: rawClasses
    });
    if (!conflict.ok) {
        return {
            ok: false,
            status: conflict.status || 409,
            error: conflict.error,
            fieldErrors: { classes: conflict.error }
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

    const preservedSet = new Set();
    const preservedKeys = new Set();
    for (let i = 0; i < requestedPreserved.length; i += 1) {
        const id = String(requestedPreserved[i] || '').trim();
        const owned = ownedById.get(id);
        if (owned && !preservedSet.has(id)) {
            preservedSet.add(id);
            preservedKeys.add(sectionKey(owned.courseCode, owned.section));
        }
    }

    const normalizedRows = rawClasses.map(classPolicy.normalizeClassRow);
    for (let i = 0; i < normalizedRows.length; i += 1) {
        const row = normalizedRows[i];
        if (preservedKeys.has(sectionKey(row.courseCode, row.section))) {
            return {
                ok: false,
                status: 400,
                error: `${row.courseCode} (${row.section}) is already in your existing teaching load.`,
                fieldErrors: { classes: `${row.courseCode} (${row.section}) is already in your existing teaching load.` }
            };
        }
    }
    const preservedSections = Array.from(preservedSet).map(function (id) { return ownedById.get(id); });
    const scheduleError = classPolicy.validateClassRows(normalizedRows, preservedSections);
    if (scheduleError) {
        return {
            ok: false,
            status: 400,
            error: scheduleError,
            fieldErrors: { classes: scheduleError }
        };
    }

    const keptIds = new Set(preservedSet);
    for (let i = 0; i < normalizedRows.length; i += 1) {
        const row = normalizedRows[i];
        const key = sectionKey(row.courseCode, row.section);
        const existing = byKey.get(key);
        const meetings = classPolicy.buildMeetingsFromClassRow(row);

        if (existing) {
            if (existing.facultyId && existing.facultyId !== facultyId) {
                return {
                    ok: false,
                    status: 409,
                    error: `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.`,
                    fieldErrors: { classes: `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.` }
                };
            }
            await db.updateOne(
                CourseSection,
                { id: existing.id },
                {
                    $set: { facultyId: facultyId, meetings: meetings },
                    $unset: { days: 1, start: 1, end: 1, campus: 1, room: 1 }
                }
            );
            keptIds.add(existing.id);
            continue;
        }

        let created = null;
        try {
            created = await createCourseSectionWithRetry({
                term: term,
                courseCode: row.courseCode,
                courseName: row.courseCode,
                section: row.section,
                facultyId: facultyId,
                meetings: meetings
            });
        } catch (err) {
            if (isDuplicateKey(err, 'term') || isDuplicateKey(err, 'courseCode') || isDuplicateKey(err, 'section')) {
                const raced = await db.findOne(CourseSection, { term: term, courseCode: row.courseCode, section: row.section }, '-_id -__v', { lean: true });
                if (raced && raced.facultyId && raced.facultyId !== facultyId) {
                    return {
                        ok: false,
                        status: 409,
                        error: `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.`,
                        fieldErrors: { classes: `${row.courseCode} (${row.section}) is already assigned to another faculty member for this term.` }
                    };
                }
                if (raced) {
                    await db.updateOne(
                        CourseSection,
                        { id: raced.id },
                        {
                            $set: { facultyId: facultyId, meetings: meetings },
                            $unset: { days: 1, start: 1, end: 1, campus: 1, room: 1 }
                        }
                    );
                    keptIds.add(raced.id);
                    continue;
                }
            }
            throw err;
        }
        if (created) {
            keptIds.add(created.id);
        }
    }

    for (const sec of ownedById.values()) {
        if (keptIds.has(sec.id)) {
            continue;
        }
        const studentRef = await db.findOne(Student, { enrolledSectionIds: sec.id }, 'id', { lean: true });
        if (studentRef) {
            await db.updateOne(CourseSection, { id: sec.id, facultyId: facultyId }, { $set: { facultyId: '' } });
        } else {
            await db.deleteOne(CourseSection, { id: sec.id, facultyId: facultyId });
        }
    }

    return { ok: true };
}

module.exports = {
    checkFacultyClassConflicts: checkFacultyClassConflicts,
    syncStudentClasses: syncStudentClasses,
    syncFacultyClasses: syncFacultyClasses
};
