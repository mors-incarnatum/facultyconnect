// import module db from ./db.js
const db = require('./db.js');

// import module Faculty from ./FacultyModel.js
const Faculty = require('./FacultyModel.js');

// import module Student from ./StudentModel.js
const Student = require('./StudentModel.js');

// import module Slot from ./SlotModel.js
const Slot = require('./SlotModel.js');

// import module Appointment from ./AppointmentModel.js
const Appointment = require('./AppointmentModel.js');

// import module Schedule from ./ScheduleModel.js
const Schedule = require('./ScheduleModel.js');

// import module CourseSection from ./CourseSectionModel.js
const CourseSection = require('./CourseSectionModel.js');

// import module declineExpiredAppointments from ./appointmentExpiry.js
const { declineExpiredAppointments } = require('./appointmentExpiry.js');

// import initial sample records from ./initialData.json
const initialData = require('./initialData.json');

// import date formatting helpers from ../utils/format.js
const format = require('../utils/format.js');

// import presentation helpers from ../utils/presentation.js
const presentation = require('../utils/presentation.js');

var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function weekdayOf(isoDate) {
    var parts = isoDate.split('-').map(Number);
    return WEEKDAYS[new Date(parts[0], parts[1] - 1, parts[2]).getDay()];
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

    // fallback: step by business days if no explicit weekday is provided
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

/*
    helper to construct a normalized WeeklyRow containing an `intervals` array
*/
function weeklyRow(day, enabled, start, end, location, campus) {
    return {
        day: day,
        enabled: enabled,
        intervals: [{ start: start, end: end, location: location, campus: campus }]
    };
}

/*
    builds a faculty member's initial weekly consultation schedule without
    overlapping their seeded CourseSection teaching windows
*/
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
    return byFaculty[facultyId] || presentation.defaultWeeklyHours(manilaRoom, lagunaRoom);
}

/*
    normalizes a legacy or current WeeklyRow into `{ day, enabled, intervals }`
    and applies any Laguna room code migrations inside each interval
*/
function migrateWeeklyRow(row, lagunaRoomMigration) {
    var hasLegacyFlat = Boolean(
        row && (
            row.start !== undefined
            || row.end !== undefined
            || row.location !== undefined
            || row.campus !== undefined
        )
    );
    var rawIntervals = presentation.intervalsOf(row);
    var changed = hasLegacyFlat || !Array.isArray(row && row.intervals);

    var migratedIntervals = rawIntervals.map(function (item) {
        var mappedLoc = lagunaRoomMigration[item.location] || item.location || '';
        if (mappedLoc !== (item.location || '')) {
            changed = true;
        }
        return {
            start: item.start,
            end: item.end,
            location: mappedLoc,
            campus: item.campus || ''
        };
    });

    return {
        changed: changed,
        row: {
            day: row.day,
            enabled: Boolean(row.enabled),
            intervals: migratedIntervals
        }
    };
}

/*
    defines an object which contains the database seeding functions
*/
const seed = {

    // exposes default weekly consultation schedule builder
    defaultWeeklyHours: presentation.defaultWeeklyHours,

    /*
        seeds each collection idempotently when empty, cleans legacy fields on
        pre-existing databases, and auto-declines any seeded pending appointments
        whose slot is within 24 hours of start
    */
    seedIfEmpty: async function () {
        var existingFaculty = await db.findMany(Faculty, {}, '+pw');
        if (existingFaculty.length === 0) {
            var facultyDocs = initialData.initialFaculty.map(function (f) {
                return Object.assign({}, f, {
                    role: 'faculty',
                    email: f.email.trim().toLowerCase(),
                    pw: f.pw
                });
            });

            await db.insertMany(Faculty, facultyDocs);
        } else {
            // backfill updated email format and per-user password for seeded faculty in pre-existing databases
            for (var fi = 0; fi < initialData.initialFaculty.length; fi++) {
                var seedFaculty = initialData.initialFaculty[fi];
                var existingFac = existingFaculty.find(function (doc) { return doc.id === seedFaculty.id; });
                var targetFacEmail = seedFaculty.email.trim().toLowerCase();
                var facPatch = {};
                if (existingFac && typeof existingFac.email === 'string' && existingFac.email.startsWith('sample.') && existingFac.email !== targetFacEmail) {
                    facPatch.email = targetFacEmail;
                }
                if (existingFac && seedFaculty.pw && (!existingFac.pw || existingFac.pw === 'password123')) {
                    facPatch.pw = seedFaculty.pw;
                }
                if (existingFac && Object.keys(facPatch).length > 0) {
                    await db.updateOne(Faculty, { id: seedFaculty.id }, {
                        $set: facPatch
                    });
                }
            }
            // remove deprecated duplicated/theming fields from pre-existing faculty documents
            await db.updateMany(Faculty, {}, {
                $unset: { courses: '', subjects: '', color: '' }
            }, { strict: false });
        }

        var existingStudents = await db.findMany(Student, {}, '+pw');
        if (existingStudents.length === 0) {
            var studentDocs = initialData.initialStudents.map(function (s) {
                return Object.assign({}, s, {
                    role: 'student',
                    email: s.email.trim().toLowerCase(),
                    pw: s.pw
                });
            });

            await db.insertMany(Student, studentDocs);
        } else {
            // backfill term enrollments, updated email format, and per-user password for seeded students in pre-existing databases
            for (var si = 0; si < initialData.initialStudents.length; si++) {
                var seedStudent = initialData.initialStudents[si];
                var existing = existingStudents.find(function (doc) { return doc.id === seedStudent.id; });
                var targetStuEmail = seedStudent.email.trim().toLowerCase();
                var stuPatch = {};
                if (existing && (!Array.isArray(existing.enrolledSectionIds) || existing.enrolledSectionIds.length === 0)) {
                    stuPatch.enrolledTerm = seedStudent.enrolledTerm || initialData.SEMESTER;
                    stuPatch.enrolledSectionIds = seedStudent.enrolledSectionIds || [];
                }
                if (existing && typeof existing.email === 'string' && existing.email.startsWith('sample.') && existing.email !== targetStuEmail) {
                    stuPatch.email = targetStuEmail;
                }
                if (existing && seedStudent.pw && (!existing.pw || existing.pw === 'password123')) {
                    stuPatch.pw = seedStudent.pw;
                }
                if (existing && Object.keys(stuPatch).length > 0) {
                    await db.updateOne(Student, { id: seedStudent.id }, {
                        $set: stuPatch
                    });
                }
            }
            // remove unused legacy fields from pre-existing student documents
            await db.updateMany(Student, {}, {
                $unset: { interests: '', motto: '' }
            }, { strict: false });
        }

        var LAGUNA_ROOM_MIGRATION = {
            'LC1-206': 'GT206',
            'LC2-104': 'EKR104',
            'MRR201': 'UH201',
            'MRR204': 'RL204'
        };

        var existingSections = await db.findMany(CourseSection, {});
        if (existingSections.length === 0 && Array.isArray(initialData.initialCourseSections)) {
            await db.insertMany(CourseSection, initialData.initialCourseSections);
        } else {
            for (var oldRoom in LAGUNA_ROOM_MIGRATION) {
                if (Object.prototype.hasOwnProperty.call(LAGUNA_ROOM_MIGRATION, oldRoom)) {
                    await db.updateMany(CourseSection, { room: oldRoom }, { $set: { room: LAGUNA_ROOM_MIGRATION[oldRoom] } });
                }
            }
        }

        var existingSlots = await db.findMany(Slot, {});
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

            await db.insertMany(Slot, slotDocs);
        } else {
            for (var oldSlotLoc in LAGUNA_ROOM_MIGRATION) {
                if (Object.prototype.hasOwnProperty.call(LAGUNA_ROOM_MIGRATION, oldSlotLoc)) {
                    await db.updateMany(Slot, { location: oldSlotLoc }, { $set: { location: LAGUNA_ROOM_MIGRATION[oldSlotLoc] } });
                }
            }
        }

        var existingAppointments = await db.findMany(Appointment, {});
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

            await db.insertMany(Appointment, appointmentDocs);
        }

        var LAGUNA_ROOMS = {
            f1: 'MRE204',
            f2: 'MRW102',
            f3: 'UH201',
            f4: 'GT206',
            f5: 'RL204',
            f6: 'EKR104'
        };

        var existingSchedules = await db.findMany(Schedule, {}, null, { lean: true });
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

            await db.insertMany(Schedule, scheduleDocs);
        } else {
            for (var sc = 0; sc < existingSchedules.length; sc++) {
                var sched = existingSchedules[sc];
                var changed = false;
                var nextWeekly = Array.isArray(sched.weekly) ? sched.weekly.map(function (w) {
                    var migrated = migrateWeeklyRow(w, LAGUNA_ROOM_MIGRATION);
                    if (migrated.changed) {
                        changed = true;
                    }
                    return migrated.row;
                }) : [];
                var nextLocation = LAGUNA_ROOM_MIGRATION[sched.location] || sched.location;
                if (nextLocation !== sched.location) {
                    changed = true;
                }
                if (changed) {
                    await db.updateOne(Schedule, { facultyId: sched.facultyId }, {
                        $set: {
                            weekly: nextWeekly,
                            location: nextLocation
                        }
                    });
                }
            }
        }

        // persist auto-declined status for any seeded pending appointments past deadline
        await declineExpiredAppointments();
    }

};

// exports the object `seed` for use in server/index.js
module.exports = seed;
