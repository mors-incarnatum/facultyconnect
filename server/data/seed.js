// import module db from ../config/db.js
const db = require('../config/db.js');

// import Mongoose models from ../models/
const User = require('../models/UserModel.js');
const Faculty = require('../models/FacultyModel.js');
const Student = require('../models/StudentModel.js');
const Slot = require('../models/SlotModel.js');
const Appointment = require('../models/AppointmentModel.js');
const Schedule = require('../models/ScheduleModel.js');
const CourseSection = require('../models/CourseSectionModel.js');

// import initial sample records from ./initialData.json
const initialData = require('./initialData.json');
const credentials = require('../utils/credentials.js');

// import date formatting and presentation helpers
const format = require('../utils/format.js');
const presentation = require('../utils/presentation.js');

var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

var LAGUNA_ROOMS = {
    f1: 'MRE204',
    f2: 'MRW102',
    f3: 'UH201',
    f4: 'GT206',
    f5: 'RL204',
    f6: 'EKR104'
};

function weekdayOf(isoDate) {
    if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        return '';
    }
    var parts = isoDate.split('-').map(Number);
    var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    if (date.getUTCFullYear() !== parts[0] || date.getUTCMonth() !== parts[1] - 1 || date.getUTCDate() !== parts[2]) {
        return '';
    }
    return WEEKDAYS[date.getUTCDay()] || '';
}

/*
    resolves a deterministic weekday date relative to `today` so seeded slots
    never land on weekends and always preserve past vs. future ordering
*/
function resolveSeedSlotDate(today, slot) {
    var offset = Number(slot.dayOffset) || 0;
    var targetDay = slot.weekday;
    if (WEEKDAYS.indexOf(targetDay) !== -1) {
        var step = offset < 0 ? -1 : 1;
        var candidate = format.addDays(today, offset);
        for (var i = 0; i < 7; i++) {
            if (weekdayOf(candidate) === targetDay) {
                return candidate;
            }
            candidate = format.addDays(candidate, step);
        }
        return candidate;
    }

    if (offset === 0) {
        var cur = today;
        while (weekdayOf(cur) === 'Saturday' || weekdayOf(cur) === 'Sunday') {
            cur = format.addDays(cur, 1);
        }
        return cur;
    }
    var dir = offset < 0 ? -1 : 1;
    var remaining = Math.abs(offset);
    var date = today;
    while (remaining > 0) {
        date = format.addDays(date, dir);
        var dn = weekdayOf(date);
        if (dn !== 'Saturday' && dn !== 'Sunday') {
            remaining--;
        }
    }
    return date;
}

function weeklyRow(day, enabled, start, end, location, campus) {
    return {
        day: day,
        enabled: enabled,
        intervals: [{ start: start, end: end, location: location, campus: campus }]
    };
}

function buildSeededWeeklyHours(facultyId, manilaRoom, lagunaRoom) {
    var byFaculty = {
        f1: [
            weeklyRow('Monday', true, '13:00', '15:00', manilaRoom, 'Manila'),
            weeklyRow('Tuesday', true, '13:30', '15:30', lagunaRoom, 'Laguna'),
            weeklyRow('Wednesday', false, '13:00', '15:00', manilaRoom, 'Manila'),
            weeklyRow('Thursday', true, '11:00', '13:00', manilaRoom, 'Manila'),
            weeklyRow('Friday', true, '14:00', '16:00', lagunaRoom, 'Laguna')
        ],
        f2: [
            weeklyRow('Monday', true, '13:30', '15:30', manilaRoom, 'Manila'),
            weeklyRow('Tuesday', true, '10:00', '12:00', lagunaRoom, 'Laguna'),
            weeklyRow('Wednesday', false, '13:00', '15:00', manilaRoom, 'Manila'),
            weeklyRow('Thursday', true, '13:30', '15:30', manilaRoom, 'Manila'),
            weeklyRow('Friday', true, '10:00', '12:00', lagunaRoom, 'Laguna')
        ],
        f3: [
            weeklyRow('Monday', true, '15:00', '17:00', manilaRoom, 'Manila'),
            weeklyRow('Tuesday', true, '13:00', '15:00', lagunaRoom, 'Laguna'),
            weeklyRow('Wednesday', false, '13:00', '15:00', manilaRoom, 'Manila'),
            weeklyRow('Thursday', true, '10:00', '12:00', manilaRoom, 'Manila'),
            weeklyRow('Friday', true, '11:00', '13:00', lagunaRoom, 'Laguna')
        ],
        f4: [
            weeklyRow('Monday', true, '12:30', '14:00', manilaRoom, 'Manila'),
            weeklyRow('Tuesday', true, '09:00', '11:00', lagunaRoom, 'Laguna'),
            weeklyRow('Wednesday', false, '13:00', '15:00', manilaRoom, 'Manila'),
            weeklyRow('Thursday', true, '10:00', '12:00', manilaRoom, 'Manila'),
            weeklyRow('Friday', true, '09:00', '11:00', lagunaRoom, 'Laguna')
        ],
        f5: [
            weeklyRow('Monday', true, '10:00', '12:00', manilaRoom, 'Manila'),
            weeklyRow('Tuesday', true, '13:00', '15:00', lagunaRoom, 'Laguna'),
            weeklyRow('Wednesday', false, '13:00', '15:00', manilaRoom, 'Manila'),
            weeklyRow('Thursday', true, '10:00', '12:00', manilaRoom, 'Manila'),
            weeklyRow('Friday', true, '09:00', '11:00', lagunaRoom, 'Laguna')
        ],
        f6: [
            weeklyRow('Monday', true, '13:00', '15:00', manilaRoom, 'Manila'),
            weeklyRow('Tuesday', true, '10:00', '12:00', lagunaRoom, 'Laguna'),
            weeklyRow('Wednesday', false, '10:00', '12:00', manilaRoom, 'Manila'),
            weeklyRow('Thursday', true, '10:00', '12:00', manilaRoom, 'Manila'),
            weeklyRow('Friday', true, '09:00', '11:00', lagunaRoom, 'Laguna')
        ]
    };
    var rows = byFaculty[facultyId] || presentation.defaultWeeklyHours(manilaRoom, lagunaRoom);
    var taughtSections = (initialData.initialCourseSections || []).filter(function (sec) {
        return sec.facultyId === facultyId;
    });
    return rows.map(function (row) {
        if (!row.enabled || !Array.isArray(row.intervals)) {
            return row;
        }
        var hasOverlap = row.intervals.some(function (iv) {
            return taughtSections.some(function (sec) {
                return (sec.meetings || []).some(function (m) {
                    return m.day === row.day && m.start < iv.end && iv.start < m.end;
                });
            });
        });
        return hasOverlap ? Object.assign({}, row, { enabled: false }) : row;
    });
}

async function prepareSeedUsers(records, role) {
    var docs = [];
    for (var i = 0; i < (records || []).length; i++) {
        var record = Object.assign({}, records[i], {
            role: role,
            email: String(records[i].email || '').trim().toLowerCase(),
            passwordHash: await credentials.hashPassword(records[i].pw)
        });
        delete record.pw;
        docs.push(record);
    }
    return docs;
}

const seed = {

    seedIfEmpty: async function () {
        var existingFaculty = await db.findMany(Faculty, {}, 'id', { limit: 1, lean: true });
        if (existingFaculty.length === 0) {
            var facultyDocs = await prepareSeedUsers(initialData.initialFaculty, 'faculty');
            if (facultyDocs.length > 0) {
                await db.insertMany(Faculty, facultyDocs);
            }
        }

        var existingStudents = await db.findMany(Student, {}, 'id', { limit: 1, lean: true });
        if (existingStudents.length === 0) {
            var studentDocs = await prepareSeedUsers(initialData.initialStudents, 'student');
            if (studentDocs.length > 0) {
                await db.insertMany(Student, studentDocs);
            }
        }

        var existingSections = await db.findMany(CourseSection, {}, 'id', { limit: 1, lean: true });
        if (existingSections.length === 0 && initialData.initialCourseSections.length > 0) {
            await db.insertMany(CourseSection, initialData.initialCourseSections);
        }

        var existingSlots = await db.findMany(Slot, {}, 'id', { limit: 1, lean: true });
        if (existingSlots.length === 0) {
            var today = format.toIso(new Date());
            var slotDocs = initialData.initialSlots.map(function (slot) {
                return {
                    id: slot.id,
                    facultyId: slot.facultyId,
                    date: resolveSeedSlotDate(today, slot),
                    start: slot.start,
                    end: slot.end,
                    mode: slot.mode,
                    location: slot.location,
                    campus: slot.mode === 'online' ? '' : (slot.campus || 'Manila'),
                    source: slot.source || 'manual'
                };
            });
            if (slotDocs.length > 0) {
                await db.insertMany(Slot, slotDocs);
            }
        }

        var existingAppointments = await db.findMany(Appointment, {}, 'id', { limit: 1, lean: true });
        if (existingAppointments.length === 0) {
            var appointmentDocs = initialData.initialAppointments.map(function (a) {
                return {
                    id: a.id,
                    studentId: a.studentId,
                    slotId: a.slotId,
                    status: a.status,
                    subject: a.subject,
                    topic: a.topic != null ? a.topic : null,
                    description: a.description != null ? a.description : null,
                    autoDeclined: Boolean(a.autoDeclined)
                };
            });
            if (appointmentDocs.length > 0) {
                await db.insertMany(Appointment, appointmentDocs);
            }
        }

        var existingSchedules = await db.findMany(Schedule, {}, 'facultyId', { limit: 1, lean: true });
        if (existingSchedules.length === 0) {
            var scheduleDocs = initialData.initialFaculty.map(function (f) {
                var manilaRoom = f.office || 'GK302A';
                var lagunaRoom = LAGUNA_ROOMS[f.id] || 'GT204';
                return {
                    facultyId: f.id,
                    weekly: buildSeededWeeklyHours(f.id, manilaRoom, lagunaRoom),
                    exceptions: [],
                    location: manilaRoom,
                    campus: f.campus || 'Manila',
                    weeks: 4
                };
            });
            if (scheduleDocs.length > 0) {
                await db.insertMany(Schedule, scheduleDocs);
            }
        }

        var legacyUsers = await db.findMany(User, { passwordHash: { $exists: false } }, null, { lean: true });
        for (var u = 0; u < legacyUsers.length; u++) {
            var legacy = legacyUsers[u];
            if (typeof legacy.pw === 'string' && credentials.isPasswordWithinLimit(legacy.pw)) {
                var passwordHash = await credentials.hashPassword(legacy.pw);
                await db.updateOne(User, { _id: legacy._id }, { $set: { passwordHash: passwordHash }, $unset: { pw: '' } }, { strict: false });
            }
        }

        // Idempotent migration for legacy CourseSection records (corrupted term, flat days, or non-canonical meetings)
        var seededSectionById = {};
        for (var sIdx = 0; sIdx < data.initialCourseSections.length; sIdx++) {
            seededSectionById[data.initialCourseSections[sIdx].id] = data.initialCourseSections[sIdx];
        }
        var legacySections = await db.findMany(CourseSection, {
            $or: [
                { term: 'Term 1, AY 2026?2027' },
                { days: { $exists: true } },
                { meetings: { $exists: false } },
                { meetings: { $size: 0 } },
                { meetings: { $size: 1 } }
            ]
        }, null, { lean: true });
        for (var ls = 0; ls < legacySections.length; ls++) {
            var sec = legacySections[ls];
            var seededMatch = seededSectionById[sec.id];
            var nextTerm = sec.term === 'Term 1, AY 2026?2027' ? CURRENT_TERM : sec.term;
            var nextMeetings = seededMatch ? seededMatch.meetings : null;
            if (!nextMeetings) {
                var src = Array.isArray(sec.meetings) && sec.meetings.length ? sec.meetings[0] : {};
                var day = src.day || (Array.isArray(sec.days) && sec.days[0]) || 'Monday';
                var pairDays = (day === 'Tuesday' || day === 'Friday') ? ['Tuesday', 'Friday'] : ['Monday', 'Thursday'];
                nextMeetings = pairDays.map(function (d) {
                    return {
                        day: d,
                        start: src.start || sec.start || '09:15',
                        end: src.end || sec.end || '10:45',
                        mode: src.mode || 'in-person',
                        campus: src.campus || sec.campus || 'Manila',
                        room: (src.room || sec.room || 'GK201').trim()
                    };
                });
            }
            await db.updateOne(
                CourseSection,
                { _id: sec._id },
                {
                    $set: { term: nextTerm, meetings: nextMeetings },
                    $unset: { days: '', start: '', end: '', campus: '', room: '' }
                },
                { strict: false }
            );
        }
    }

};

module.exports = seed;
