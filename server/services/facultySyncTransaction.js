const db = require('../config/db.js');
const CourseSection = require('../models/CourseSectionModel.js');
const { isDuplicateKey } = require('../utils/mongoErrors.js');

const VALID_STATUSES = ['open', 'committed', 'rolled_back'];

function cloneMeetings(meetings) {
    if (!Array.isArray(meetings)) {
        return [];
    }
    return meetings.map(function (meeting) {
        return Object.assign({}, meeting);
    });
}

function cloneUpdateSnapshot(snapshot) {
    const before = (snapshot && snapshot.before) || {};
    return {
        id: snapshot && snapshot.id,
        before: {
            facultyId: before.facultyId || '',
            meetings: cloneMeetings(before.meetings)
        }
    };
}

function cloneSectionDoc(doc) {
    const source = doc || {};
    return {
        id: source.id,
        term: source.term,
        courseCode: source.courseCode,
        courseName: source.courseName || source.courseCode,
        section: source.section,
        facultyId: source.facultyId || '',
        meetings: cloneMeetings(source.meetings)
    };
}

function normalizeStatus(status) {
    if (VALID_STATUSES.includes(status)) {
        return status;
    }
    return 'open';
}

function copyCreatedIds(rawIds) {
    if (Array.isArray(rawIds)) {
        return rawIds.slice();
    }
    return [];
}

function copyMappedArray(rawItems, mapper) {
    if (Array.isArray(rawItems)) {
        return rawItems.map(mapper);
    }
    return [];
}

function buildSnapshotUndoEntries(tx) {
    const entries = [];
    tx.createdSectionIds.forEach(function (id) {
        entries.push({ kind: 'create', id: id });
    });
    tx.updatedSnapshots.forEach(function (snap) {
        entries.push({ kind: 'update', snapshot: snap });
    });
    tx.deletedSnapshots.forEach(function (doc) {
        entries.push({ kind: 'delete', snapshot: doc });
    });
    return entries;
}

async function restoreDeletedSection(doc) {
    try {
        await db.insertOne(CourseSection, cloneSectionDoc(doc));
    } catch (err) {
        if (!isDuplicateKey(err, 'id')) {
            throw err;
        }
    }
}

async function revertUndoEntry(entry) {
    if (entry.kind === 'create') {
        await db.deleteOne(CourseSection, { id: entry.id });
        return;
    }
    if (entry.kind === 'update') {
        const snap = entry.snapshot;
        await db.updateOne(
            CourseSection,
            { id: snap.id },
            { $set: { facultyId: snap.before.facultyId, meetings: cloneMeetings(snap.before.meetings) } }
        );
        return;
    }
    if (entry.kind === 'delete') {
        await restoreDeletedSection(entry.snapshot);
    }
}

class FacultySyncTransaction {
    constructor(initial, session) {
        const seed = initial || {};
        this.createdSectionIds = copyCreatedIds(seed.createdSectionIds);
        this.updatedSnapshots = copyMappedArray(seed.updatedSnapshots, cloneUpdateSnapshot);
        this.deletedSnapshots = copyMappedArray(seed.deletedSnapshots, cloneSectionDoc);
        this.status = normalizeStatus(seed.status);
        this.session = session;
        this._undoLog = [];
    }

    assertOpen() {
        if (this.status !== 'open') {
            throw new Error(`FacultySyncTransaction is ${this.status} and cannot be modified.`);
        }
    }

    async updateSection(existing, nextFields) {
        this.assertOpen();
        const snapshot = cloneUpdateSnapshot({
            id: existing.id,
            before: {
                facultyId: existing.facultyId || '',
                meetings: existing.meetings
            }
        });
        await db.updateOne(
            CourseSection,
            { id: existing.id },
            { $set: nextFields },
            { session: this.session }
        );
        this.updatedSnapshots.push(snapshot);
        this._undoLog.push({ kind: 'update', snapshot: snapshot });
    }

    async createSection(createFn) {
        this.assertOpen();
        const created = await createFn();
        if (created && created.id) {
            this.createdSectionIds.push(created.id);
            this._undoLog.push({ kind: 'create', id: created.id });
        }
        return created;
    }

    async releaseSection(existing, hasStudentHolder) {
        this.assertOpen();
        if (hasStudentHolder) {
            await this.updateSection(existing, { facultyId: '' });
            return;
        }
        const snapshot = cloneSectionDoc(existing);
        await db.deleteOne(CourseSection, { id: existing.id }, { session: this.session });
        this.deletedSnapshots.push(snapshot);
        this._undoLog.push({ kind: 'delete', snapshot: snapshot });
    }

    commit() {
        this.assertOpen();
        this.status = 'committed';
        return this.toSnapshot();
    }

    async rollback() {
        if (this.status === 'rolled_back') {
            return;
        }
        let entries = this._undoLog;
        if (!entries.length) {
            entries = buildSnapshotUndoEntries(this);
        }
        for (let i = entries.length - 1; i >= 0; i -= 1) {
            await revertUndoEntry(entries[i]);
        }
        this.status = 'rolled_back';
    }

    toSnapshot() {
        return {
            createdSectionIds: this.createdSectionIds.slice(),
            updatedSnapshots: this.updatedSnapshots.map(cloneUpdateSnapshot),
            deletedSnapshots: this.deletedSnapshots.map(cloneSectionDoc),
            status: this.status
        };
    }

    static fromSnapshot(snapshot) {
        return new FacultySyncTransaction(snapshot || {});
    }
}

module.exports = FacultySyncTransaction;
