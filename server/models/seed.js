// import module db from ./db.js
const db = require('./db.js');

// import module Faculty from ./FacultyModel.js
const Faculty = require('./FacultyModel.js');

// import base model User from ./UserModel.js for cross-role ID and email checks
const User = require('./UserModel.js');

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
const credentials = require('../utils/credentials.js');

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
        if (process.env.NODE_ENV === 'production') {
            return { skipped: true };
        }

        var existingUsers = await db.findMany(User, {}, 'id email', { lean: true });
        var knownUserIds = new Set(existingUsers.map(function (user) { return user.id; }));
        var knownUserEmails = new Set(existingUsers.map(function (user) {
            return typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
        }));

        // Reserve sample identities across both discriminators in the shared users collection.
        async function unclaimedSeedUsers(records, role) {
            var available = [];
            for (var i = 0; i < (records || []).length; i++) {
                var record = records[i];
                var email = typeof record.email === 'string' ? record.email.trim().toLowerCase() : '';
                if (!record.id || !email || knownUserIds.has(record.id) || knownUserEmails.has(email)) {
                    continue;
                }
                var seedUser = Object.assign({}, record, {
                    role: role,
                    email: email,
                    passwordHash: await credentials.hashPassword(record.pw),
                    isSeedAccount: true
                });
                delete seedUser.pw;
                available.push(seedUser);
                existingUsers.push({ id: record.id, email: email, role: role });
                knownUserIds.add(record.id);
                knownUserEmails.add(email);
            }
            return available;
        }

        var fixtureIds = initialData.initialFaculty.concat(initialData.initialStudents).map(function (record) {
            return record.id;
        });
        if (fixtureIds.length) {
            await db.updateMany(User, { id: { $in: fixtureIds } }, { $set: { isSeedAccount: true } });
        }

        // Avoid colliding a legacy sample-email migration with any other role's account.
        function emailAvailableForUser(email, userId) {
            var normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
            return !existingUsers.some(function (user) {
                return user.id !== userId
                    && typeof user.email === 'string'
                    && user.email.trim().toLowerCase() === normalizedEmail;
            });
        }

        var existingFaculty = await db.findMany(Faculty, {});
        if (existingFaculty.length > 0) {
            // backfill only the legacy sample email format; existing credentials are never replaced
            for (var fi = 0; fi < initialData.initialFaculty.length; fi++) {
                var seedFaculty = initialData.initialFaculty[fi];
                var existingFac = existingFaculty.find(function (doc) { return doc.id === seedFaculty.id; });
                var targetFacEmail = seedFaculty.email.trim().toLowerCase();
                var facPatch = {};
                if (existingFac && typeof existingFac.email === 'string' && existingFac.email.startsWith('sample.') && existingFac.email !== targetFacEmail && emailAvailableForUser(targetFacEmail, seedFaculty.id)) {
                    facPatch.email = targetFacEmail;
                }
                if (existingFac && Object.keys(facPatch).length > 0) {
                    await db.updateOne(Faculty, { id: seedFaculty.id }, {
                        $set: facPatch
                    });
                    if (facPatch.email) {
                        var facultyUser = existingUsers.find(function (user) { return user.id === seedFaculty.id; });
                        if (facultyUser) {
                            knownUserEmails.delete(facultyUser.email.trim().toLowerCase());
                            facultyUser.email = facPatch.email;
                            knownUserEmails.add(facPatch.email.trim().toLowerCase());
                        }
                    }
                }
            }
            // remove deprecated duplicated/theming fields from pre-existing faculty documents
            await db.updateMany(Faculty, {}, {
                $unset: { courses: '', subjects: '', color: '' }
            }, { strict: false });
        }

        // Add newly introduced sample faculty without replacing accounts that already use their IDs or emails.
        var missingFaculty = await unclaimedSeedUsers(initialData.initialFaculty, 'faculty');
        if (missingFaculty.length > 0) {
            await db.insertMany(Faculty, missingFaculty);
            existingFaculty = existingFaculty.concat(missingFaculty);
        }

        // Upgrade the previous demo enrollment defaults once, without overwriting custom selections.
        // The marker is written in the same atomic update as the optional roster change.
        var ENROLLMENT_MIGRATION_VERSION = 'phase2-enrollment-v1';
        var legacySeedEnrollments = {
            s1: ['sec24', 'sec25', 'sec26', 'sec28'],
            s2: ['sec53', 'sec54', 'sec38', 'sec39'],
            s3: ['sec48', 'sec49'],
            s4: ['sec40', 'sec41', 'sec42', 'sec43'],
            s5: ['sec18', 'sec08', 'sec44', 'sec55'],
            s6: ['sec13'],
            s7: ['sec18', 'sec19', 'sec20', 'sec21'],
            s8: ['sec24', 'sec25', 'sec26', 'sec28'],
            s9: ['sec34', 'sec35', 'sec36'],
            s10: ['sec24', 'sec25', 'sec26', 'sec28'],
            s11: ['sec53', 'sec54', 'sec38', 'sec39'],
            s12: ['sec50', 'sec51', 'sec52', 'sec47'],
            s13: ['sec40', 'sec41', 'sec42', 'sec43'],
            s14: ['sec10', 'sec45', 'sec46', 'sec47']
        };

        // Use lean/raw documents so an absent roster field is not confused with
        // Mongoose's defaulted [] value during migration classification.
        var existingStudents = await db.findMany(Student, {}, '+seedEnrollmentMigrationVersion', { lean: true });
        if (existingStudents.length > 0) {
            // backfill only term enrollments and legacy sample email formats
            for (var si = 0; si < initialData.initialStudents.length; si++) {
                var seedStudent = initialData.initialStudents[si];
                var existing = existingStudents.find(function (doc) { return doc.id === seedStudent.id; });
                var targetStuEmail = seedStudent.email.trim().toLowerCase();
                var stuPatch = {};
                var migrationPatch = null;
                // Migrate only matching demo identities with missing or unchanged legacy enrollments.
                // An intentionally empty array is a deliberate roster choice, not a legacy fixture.
                var targetTerm = seedStudent.enrolledTerm || initialData.SEMESTER;
                if (existing && typeof existing.email === 'string'
                    && existing.email.trim().toLowerCase() === targetStuEmail
                    && (!existing.enrolledTerm || existing.enrolledTerm === targetTerm)) {
                    var currentIds = Array.isArray(existing.enrolledSectionIds) ? existing.enrolledSectionIds : [];
                    var rosterFieldAbsent = !Object.prototype.hasOwnProperty.call(existing, 'enrolledSectionIds');
                    var legacyIds = legacySeedEnrollments[seedStudent.id] || [];
                    var matchesLegacy = currentIds.length === legacyIds.length
                        && new Set(currentIds).size === currentIds.length
                        && currentIds.every(function (id) { return legacyIds.indexOf(id) !== -1; });
                    if (rosterFieldAbsent || (matchesLegacy && legacyIds.length > 0)) {
                        migrationPatch = {
                            enrolledTerm: targetTerm,
                            enrolledSectionIds: seedStudent.enrolledSectionIds || [],
                            seedEnrollmentMigrationVersion: ENROLLMENT_MIGRATION_VERSION
                        };
                    }
                    // Do not race the migration CAS by separately changing its term preimage.
                    if (!existing.enrolledTerm && !migrationPatch) {
                        stuPatch.enrolledTerm = targetTerm;
                    }
                }
                if (existing && typeof existing.email === 'string' && existing.email.startsWith('sample.') && existing.email !== targetStuEmail && emailAvailableForUser(targetStuEmail, seedStudent.id)) {
                    stuPatch.email = targetStuEmail;
                }
                if (existing && Object.keys(stuPatch).length > 0) {
                    await db.updateOne(Student, { id: seedStudent.id }, { $set: stuPatch });
                    if (stuPatch.email) {
                        var studentUser = existingUsers.find(function (user) { return user.id === seedStudent.id; });
                        if (studentUser) {
                            knownUserEmails.delete(studentUser.email.trim().toLowerCase());
                            studentUser.email = stuPatch.email;
                            knownUserEmails.add(stuPatch.email.trim().toLowerCase());
                        }
                    }
                }
                if (existing && migrationPatch) {
                    // Atomic compare-and-set: only the exact known legacy preimage
                    // can be migrated, and concurrent/restarted seeds become no-ops.
                    var observedEmail = existing.email.trim().toLowerCase();
                    var observedRoster = rosterFieldAbsent
                        ? { $exists: false }
                        : existing.enrolledSectionIds;
                    var observedTerm = existing.enrolledTerm
                        ? targetTerm
                        : { $exists: false };
                    await db.updateOne(Student, {
                        id: seedStudent.id,
                        email: observedEmail,
                        enrolledTerm: observedTerm,
                        enrolledSectionIds: observedRoster,
                        seedEnrollmentMigrationVersion: { $exists: false }
                    }, { $set: migrationPatch });
                }
            }
            // remove unused legacy fields from pre-existing student documents
            await db.updateMany(Student, {}, {
                $unset: { interests: '', motto: '' }
            }, { strict: false });
        }

        // Add newly introduced fictional demo students to existing databases without replacing user-managed records.
        var missingStudents = await unclaimedSeedUsers(initialData.initialStudents, 'student');
        if (missingStudents.length > 0) {
            await db.insertMany(Student, missingStudents);
            existingStudents = existingStudents.concat(missingStudents);
        }

        var LAGUNA_ROOM_MIGRATION = {
            'LC1-206': 'GT206',
            'LC2-104': 'EKR104',
            'MRR201': 'UH201',
            'MRR204': 'RL204'
        };

        // Rename the old courseTitle field in existing database records to match the Course Name field.
        await db.updateMany(CourseSection, {
            courseTitle: { $exists: true },
            courseName: { $exists: false }
        }, {
            $rename: { courseTitle: 'courseName' }
        }, { strict: false });

        var existingSections = await db.findMany(CourseSection, {});
        // Replace only the verified old IS course fixtures when their exact seeded section identity still matches.
        var isCourseSectionMigrations = [
            { id: 'sec40', fromCode: 'IS00302', fromTitle: 'Process and Enterprise Automation', toCode: 'ITISMOB', toTitle: 'Mobile Applications Development' },
            { id: 'sec41', fromCode: 'IS00303', fromTitle: 'Data Engineering for IS', toCode: 'ISANDE2', toTitle: 'Systems Design and Development' },
            { id: 'sec42', fromCode: 'IS00311', fromTitle: 'AI Systems in Organizations', toCode: 'ISSYSAD', toTitle: 'Systems Administration' },
            { id: 'sec43', fromCode: 'IS00312', fromTitle: 'Cloud & Edge Infrastructure for IS', toCode: 'ISELEC1', toTitle: 'IS Elective 1' }
        ];
        for (var isMigrationIndex = 0; isMigrationIndex < isCourseSectionMigrations.length; isMigrationIndex++) {
            var isMigration = isCourseSectionMigrations[isMigrationIndex];
            var targetSeedSection = initialData.initialCourseSections.find(function (section) {
                return section.id === isMigration.id
                    && section.term === initialData.SEMESTER
                    && section.section === 'S11'
                    && section.facultyId === 'f9'
                    && section.courseCode === isMigration.toCode
                    && section.courseName === isMigration.toTitle;
            });
            var oldSeedSection = existingSections.find(function (section) {
                return section.id === isMigration.id
                    && section.term === initialData.SEMESTER
                    && section.section === 'S11'
                    && section.facultyId === 'f9'
                    && section.courseCode === isMigration.fromCode
                    && section.courseName === isMigration.fromTitle;
            });
            if (!targetSeedSection || !oldSeedSection) {
                continue;
            }

            // Leave a separately managed offering with the target code and section unchanged.
            var targetOfferingExists = existingSections.some(function (section) {
                return section.id !== isMigration.id
                    && section.term === initialData.SEMESTER
                    && section.courseCode === isMigration.toCode
                    && section.section === 'S11';
            });
            if (targetOfferingExists) {
                console.warn('Skipped IS course fixture migration for ' + isMigration.id + ' because the target offering already exists.');
                continue;
            }

            await db.updateOne(CourseSection, {
                id: isMigration.id,
                term: initialData.SEMESTER,
                section: 'S11',
                facultyId: 'f9',
                courseCode: isMigration.fromCode,
                courseName: isMigration.fromTitle
            }, {
                $set: {
                    courseCode: isMigration.toCode,
                    courseName: isMigration.toTitle
                }
            });
            oldSeedSection.courseCode = isMigration.toCode;
            oldSeedSection.courseName = isMigration.toTitle;
        }

        // Remove only the obsolete fixed demo offerings that no longer belong to the CS-ST sample flowchart.
        var obsoleteSeedSectionIds = [
            'sec14', 'sec15', 'sec16', 'sec17',
            'sec22', 'sec23', 'sec27',
            'sec29', 'sec30', 'sec31', 'sec32', 'sec33', 'sec37'
        ];
        var studentReferencedSectionIds = new Set();
        existingStudents.forEach(function (student) {
            (student.enrolledSectionIds || []).forEach(function (sectionId) {
                studentReferencedSectionIds.add(sectionId);
            });
        });
        var obsoleteExistingSections = existingSections.filter(function (section) {
            return obsoleteSeedSectionIds.indexOf(section.id) !== -1
                && section.term === initialData.SEMESTER
                && !studentReferencedSectionIds.has(section.id)
                && !/^(CC|CS|IT|IS|ST|NS|CE)/.test(section.courseCode);
        });
        var obsoleteExistingSectionIds = obsoleteExistingSections.map(function (section) { return section.id; });
        if (obsoleteExistingSectionIds.length > 0) {
            await db.deleteMany(CourseSection, {
                id: { $in: obsoleteExistingSectionIds },
                term: initialData.SEMESTER
            });
            existingSections = existingSections.filter(function (section) {
                return obsoleteExistingSectionIds.indexOf(section.id) === -1;
            });
        }
        if (existingSections.length === 0 && Array.isArray(initialData.initialCourseSections)) {
            await db.insertMany(CourseSection, initialData.initialCourseSections);
        } else {
            // Add new fixed demo offerings without rewriting existing section assignments.
            var knownSectionIds = new Set(existingSections.map(function (section) { return section.id; }));
            var missingSections = initialData.initialCourseSections.filter(function (section) {
                return !knownSectionIds.has(section.id);
            });
            if (missingSections.length > 0) {
                await db.insertMany(CourseSection, missingSections);
            }
            // Update only verified seeded offerings that now define meeting-level locations.
            var sectionsWithMeetings = initialData.initialCourseSections.filter(function (section) {
                return Array.isArray(section.meetings) && section.meetings.length > 0;
            });
            for (var meetingSectionIndex = 0; meetingSectionIndex < sectionsWithMeetings.length; meetingSectionIndex++) {
                var seededMeetingSection = sectionsWithMeetings[meetingSectionIndex];
                var matchingExistingSection = existingSections.find(function (section) {
                    return section.id === seededMeetingSection.id
                        && section.term === seededMeetingSection.term
                        && section.courseCode === seededMeetingSection.courseCode
                        && section.section === seededMeetingSection.section;
                });
                if (matchingExistingSection) {
                    await db.updateOne(CourseSection, {
                        id: seededMeetingSection.id,
                        term: seededMeetingSection.term,
                        courseCode: seededMeetingSection.courseCode,
                        section: seededMeetingSection.section
                    }, {
                        $set: {
                            days: seededMeetingSection.days,
                            start: seededMeetingSection.start,
                            end: seededMeetingSection.end,
                            campus: seededMeetingSection.campus,
                            room: seededMeetingSection.room,
                            meetings: seededMeetingSection.meetings
                        }
                    });
                }
            }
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
        var eligibleSeedFacultyIds = new Set();
        initialData.initialFaculty.forEach(function (faculty) {
            var expectedEmail = typeof faculty.email === 'string' ? faculty.email.trim().toLowerCase() : '';
            var matchingFaculty = existingFaculty.find(function (existing) {
                return existing.id === faculty.id
                    && typeof existing.email === 'string'
                    && (
                        existing.email.trim().toLowerCase() === expectedEmail
                        || existing.email.trim().toLowerCase().startsWith('sample.')
                    );
            });
            if (matchingFaculty) {
                eligibleSeedFacultyIds.add(faculty.id);
            }
        });
        if (existingSchedules.length === 0) {
            var scheduleDocs = initialData.initialFaculty.filter(function (faculty) {
                return eligibleSeedFacultyIds.has(faculty.id);
            }).map(function (f) {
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
            // Keep the snapshot current so the missing-schedule backfill below does not duplicate inserts.
            existingSchedules = scheduleDocs;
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

        // Add default schedules only for seeded faculty without a schedule; existing faculty schedules remain untouched.
        var knownScheduleFacultyIds = new Set(existingSchedules.map(function (schedule) { return schedule.facultyId; }));
        var missingSchedules = initialData.initialFaculty.filter(function (faculty) {
            return eligibleSeedFacultyIds.has(faculty.id) && !knownScheduleFacultyIds.has(faculty.id);
        }).map(function (faculty) {
            var manilaRoom = faculty.office || 'GK302A';
            var lagunaRoom = LAGUNA_ROOMS[faculty.id] || 'GT204';
            return {
                facultyId: faculty.id,
                weekly: buildSeededWeeklyHours(faculty.id, manilaRoom, lagunaRoom),
                exceptions: [],
                location: manilaRoom,
                campus: faculty.campus || 'Manila',
                weeks: 4
            };
        });
        if (missingSchedules.length > 0) {
            await db.insertMany(Schedule, missingSchedules);
        }

        // persist auto-declined status for any seeded pending appointments past deadline
        await declineExpiredAppointments();
    }

};

// exports the object `seed` for use in server/index.js
module.exports = seed;
