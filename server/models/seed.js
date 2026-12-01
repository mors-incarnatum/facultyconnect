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
const { isDuplicateKey } = require('./mongoErrors.js');
const { fixtureIdentityFilters } = require('./fixtureIdentities.js');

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

// The five sections that originally stored a duplicated flat meeting window.
// Keep this one-way migration map separate from the compact fixture payload.
var LEGACY_MEETING_FLAT_PREIMAGES = {
    sec18: { days: ['Tuesday', 'Friday'], start: '11:00', end: '12:30', campus: 'Manila', room: 'GK302B' },
    sec21: { days: ['Tuesday', 'Friday'], start: '13:00', end: '14:30', campus: 'Manila', room: 'UH201' },
    sec26: { days: ['Tuesday', 'Friday'], start: '11:00', end: '12:30', campus: 'Manila', room: 'UH201' },
    sec34: { days: ['Wednesday'], start: '13:00', end: '15:00', campus: 'Manila', room: 'V302' },
    sec35: { days: ['Tuesday', 'Friday'], start: '15:00', end: '16:30', campus: 'Manila', room: 'UH201' }
};

// One historical database used GK202 on sec18 while already retaining a
// structured meetings array. It is accepted only for redundant-field cleanup;
// flat-only conversion remains pinned to the canonical GK302B preimage above.
var LEGACY_DUAL_MEETING_FLAT_ALIASES = {
    sec18: [{ days: ['Tuesday', 'Friday'], start: '11:00', end: '12:30', campus: 'Manila', room: 'GK202' }]
};

function hasLegacyMeetingFlatPreimage(section, expected) {
    return section
        && Array.isArray(section.days)
        && section.days.length === expected.days.length
        && section.days.every(function (day, index) { return day === expected.days[index]; })
        && section.start === expected.start
        && section.end === expected.end
        && section.campus === expected.campus
        && section.room === expected.room;
}

function meetingsLeafFilter(meetings) {
    var filter = { meetings: { $size: meetings.length } };
    meetings.forEach(function (meeting, index) {
        filter['meetings.' + index + '.day'] = meeting.day;
        filter['meetings.' + index + '.start'] = meeting.start;
        filter['meetings.' + index + '.end'] = meeting.end;
        filter['meetings.' + index + '.mode'] = meeting.mode;
        filter['meetings.' + index + '.campus'] = meeting.campus;
        filter['meetings.' + index + '.room'] = meeting.room;
    });
    return filter;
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

        // Build the unique indexes before any fixture insert can rely on them.
        var indexedModels = [User, Faculty, Student, CourseSection, Slot, Appointment, Schedule];
        for (var modelIndex = 0; modelIndex < indexedModels.length; modelIndex++) {
            await db.ensureIndexes(indexedModels[modelIndex]);
        }

        var seedIdentityFilters = fixtureIdentityFilters();
        var existingUsers = await db.findMany(User, {}, 'id email', { lean: true });
        var knownUserIds = new Set(existingUsers.map(function (user) { return user.id; }));
        var knownUserEmails = new Set(existingUsers.map(function (user) {
            return typeof user.email === 'string' ? user.email.trim().toLowerCase() : '';
        }));

        async function insertMissingRecords(Model, records) {
            for (var recordIndex = 0; recordIndex < records.length; recordIndex++) {
                try {
                    await db.insertOne(Model, records[recordIndex]);
                } catch (error) {
                    var expectedDuplicate = isDuplicateKey(error, 'id')
                        || isDuplicateKey(error, 'email')
                        || isDuplicateKey(error, 'facultyId')
                        || isDuplicateKey(error, '_id');
                    if (!expectedDuplicate) {
                        throw error;
                    }
                }
            }
        }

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
                var isHistoricalFacultyIdentity = existingFac
                    && typeof existingFac.email === 'string'
                    && seedIdentityFilters.some(function (identity) {
                        return identity.id === seedFaculty.id
                            && identity.role === 'faculty'
                            && identity.email === existingFac.email.trim().toLowerCase();
                    });
                if (isHistoricalFacultyIdentity && existingFac.email.trim().toLowerCase() !== targetFacEmail && emailAvailableForUser(targetFacEmail, seedFaculty.id)) {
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
            await insertMissingRecords(Faculty, missingFaculty);
            existingFaculty = await db.findMany(Faculty, {});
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
                var isHistoricalStudentIdentity = existing
                    && typeof existing.email === 'string'
                    && seedIdentityFilters.some(function (identity) {
                        return identity.id === seedStudent.id
                            && identity.role === 'student'
                            && identity.email === existing.email.trim().toLowerCase();
                    });
                if (isHistoricalStudentIdentity && existing.email.trim().toLowerCase() !== targetStuEmail && emailAvailableForUser(targetStuEmail, seedStudent.id)) {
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
            await insertMissingRecords(Student, missingStudents);
            existingStudents = await db.findMany(Student, {}, '+seedEnrollmentMigrationVersion', { lean: true });
        }

        // Dependency fixtures must point to a verified discriminator identity,
        // not merely to a reused application ID with a different email.
        var verifiedSeedFacultyIds = new Set(existingFaculty.filter(function (existing) {
            return seedIdentityFilters.some(function (identity) {
                return identity.role === 'faculty'
                    && identity.id === existing.id
                    && typeof existing.email === 'string'
                    && identity.email === existing.email.trim().toLowerCase();
            });
        }).map(function (faculty) { return faculty.id; }));
        var verifiedSeedStudentIds = new Set(existingStudents.filter(function (existing) {
            return seedIdentityFilters.some(function (identity) {
                return identity.role === 'student'
                    && identity.id === existing.id
                    && typeof existing.email === 'string'
                    && identity.email === existing.email.trim().toLowerCase();
            });
        }).map(function (student) { return student.id; }));

        // Mark only records that still match a complete fixture identity. An ID
        // alone is not enough because a user may have been reassigned that ID.
        if (seedIdentityFilters.length > 0) {
            await db.updateMany(User, { $or: seedIdentityFilters }, { $set: { isSeedAccount: true } });
            // Existing demo fixtures already have password hashes; remove only
            // their obsolete plaintext copy, never a user-managed password.
            await db.updateMany(
                User,
                {
                    $or: seedIdentityFilters,
                    isSeedAccount: true,
                    passwordHash: /^\$2[aby]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/,
                    pw: { $exists: true }
                },
                { $unset: { pw: '' } },
                { strict: false }
            );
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
        var knownFacultyIds = verifiedSeedFacultyIds;
        var seededCourseSections = Array.isArray(initialData.initialCourseSections)
            ? initialData.initialCourseSections.filter(function (section) {
                return knownFacultyIds.has(section.facultyId);
            })
            : [];
        if (existingSections.length === 0 && seededCourseSections.length > 0) {
            await insertMissingRecords(CourseSection, seededCourseSections);
        } else {
            // Add new fixed demo offerings without rewriting existing section assignments.
            var knownSectionIds = new Set(existingSections.map(function (section) { return section.id; }));
            var missingSections = seededCourseSections.filter(function (section) {
                return !knownSectionIds.has(section.id);
            });
            if (missingSections.length > 0) {
                await insertMissingRecords(CourseSection, missingSections);
            }
            // Convert only the verified legacy flat preimage to meeting-level
            // data. Existing structured meetings may be faculty-managed custom data.
            var sectionsWithMeetings = seededCourseSections.filter(function (section) {
                return Array.isArray(section.meetings) && section.meetings.length > 0;
            });
            for (var meetingSectionIndex = 0; meetingSectionIndex < sectionsWithMeetings.length; meetingSectionIndex++) {
                var seededMeetingSection = sectionsWithMeetings[meetingSectionIndex];
                var matchingExistingSection = existingSections.find(function (section) {
                    return section.id === seededMeetingSection.id
                        && section.term === seededMeetingSection.term
                        && section.courseCode === seededMeetingSection.courseCode
                        && section.section === seededMeetingSection.section
                        && section.facultyId === seededMeetingSection.facultyId;
                });
                var legacyPreimage = LEGACY_MEETING_FLAT_PREIMAGES[seededMeetingSection.id];
                var dualPreimages = [legacyPreimage].concat(LEGACY_DUAL_MEETING_FLAT_ALIASES[seededMeetingSection.id] || []);
                var existingHasStructuredMeetings = matchingExistingSection
                    && Array.isArray(matchingExistingSection.meetings)
                    && matchingExistingSection.meetings.length > 0;
                var matchedFlatPreimage = dualPreimages.find(function (preimage) {
                    return hasLegacyMeetingFlatPreimage(matchingExistingSection, preimage);
                });
                var isKnownLegacyPreimage = matchingExistingSection
                    && legacyPreimage
                    && hasLegacyMeetingFlatPreimage(matchingExistingSection, legacyPreimage);
                if (isKnownLegacyPreimage || (existingHasStructuredMeetings && matchedFlatPreimage)) {
                    // Only the canonical flat shape can be converted into a new
                    // meetings array. Alternate historical aliases are cleanup-
                    // only and retain the stored structured meetings.
                    var conversionPreimage = existingHasStructuredMeetings ? matchedFlatPreimage : legacyPreimage;
                    var conversionFilter = {
                        id: seededMeetingSection.id,
                        term: seededMeetingSection.term,
                        courseCode: seededMeetingSection.courseCode,
                        section: seededMeetingSection.section,
                        facultyId: seededMeetingSection.facultyId,
                        days: conversionPreimage.days,
                        start: conversionPreimage.start,
                        end: conversionPreimage.end,
                        campus: conversionPreimage.campus,
                        room: conversionPreimage.room
                    };
                    if (existingHasStructuredMeetings) {
                        // Keep the stored meeting array (including faculty edits),
                        // but CAS against its current leaf values before removing
                        // only the verified redundant flat preimage.
                        Object.assign(conversionFilter, meetingsLeafFilter(matchingExistingSection.meetings));
                    } else if (!Array.isArray(matchingExistingSection.meetings)) {
                        conversionFilter.meetings = { $exists: false };
                    } else {
                        // An explicitly empty structured array is faculty-managed data.
                        continue;
                    }
                    var conversionUpdate = {
                        $unset: {
                            days: '',
                            start: '',
                            end: '',
                            campus: '',
                            room: ''
                        }
                    };
                    if (!existingHasStructuredMeetings) {
                        conversionUpdate.$set = { meetings: seededMeetingSection.meetings };
                    }
                    await db.updateOne(CourseSection, conversionFilter, conversionUpdate);
                }
            }
            for (var oldRoom in LAGUNA_ROOM_MIGRATION) {
                if (Object.prototype.hasOwnProperty.call(LAGUNA_ROOM_MIGRATION, oldRoom)) {
                    await db.updateMany(CourseSection, { room: oldRoom }, { $set: { room: LAGUNA_ROOM_MIGRATION[oldRoom] } });
                }
            }
        }

        var existingSlots = await db.findMany(Slot, {});
        // A populated slots collection may represent intentional faculty
        // deletions. Without a durable seed marker, only bootstrap an empty
        // collection so startup never resurrects removed demo slots.
        var shouldBootstrapSlots = existingSlots.length === 0;
        var knownSlotIds = new Set(existingSlots.map(function (slot) { return slot.id; }));
        var today = format.toIso(new Date());
        var slotDocs = initialData.initialSlots.filter(function (slot) {
            return shouldBootstrapSlots
                && knownFacultyIds.has(slot.facultyId)
                && !knownSlotIds.has(slot.id);
        }).map(function (slot) {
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
            await insertMissingRecords(Slot, slotDocs);
            existingSlots = await db.findMany(Slot, {});
        }
        if (existingSlots.length > 0) {
            for (var oldSlotLoc in LAGUNA_ROOM_MIGRATION) {
                if (Object.prototype.hasOwnProperty.call(LAGUNA_ROOM_MIGRATION, oldSlotLoc)) {
                    await db.updateMany(Slot, { location: oldSlotLoc }, { $set: { location: LAGUNA_ROOM_MIGRATION[oldSlotLoc] } });
                }
            }
        }

        var existingAppointments = await db.findMany(Appointment, {});
        var knownStudentIds = verifiedSeedStudentIds;
        var expectedSeedSlots = new Map(slotDocs.map(function (slot) { return [slot.id, slot]; }));
        knownSlotIds = new Set(existingSlots.filter(function (slot) {
            var expected = expectedSeedSlots.get(slot.id);
            return expected
                && slot.facultyId === expected.facultyId
                && slot.date === expected.date
                && slot.start === expected.start
                && slot.end === expected.end
                && slot.mode === expected.mode;
        }).map(function (slot) { return slot.id; }));
        var knownAppointmentIds = new Set(existingAppointments.map(function (appointment) { return appointment.id; }));
        // Appointments are coupled to the slot bootstrap. Do not repopulate an
        // empty appointments collection when slots were already populated by an
        // unknown/manual source.
        var appointmentDocs = initialData.initialAppointments.filter(function (appointment) {
            return shouldBootstrapSlots
                && existingAppointments.length === 0
                && knownStudentIds.has(appointment.studentId)
                && knownSlotIds.has(appointment.slotId)
                && !knownAppointmentIds.has(appointment.id);
        }).map(function (a) {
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
            await insertMissingRecords(Appointment, appointmentDocs);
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
        var eligibleSeedFacultyIds = verifiedSeedFacultyIds;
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
                await insertMissingRecords(Schedule, scheduleDocs);
            }
            // Keep the snapshot authoritative so a resumed/concurrent seed does
            // not attempt to create the same faculty schedule again.
            existingSchedules = await db.findMany(Schedule, {}, null, { lean: true });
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
            await insertMissingRecords(Schedule, missingSchedules);
        }

        // persist auto-declined status for any seeded pending appointments past deadline
        await declineExpiredAppointments();
    }

};

// exports the object `seed` for use in server/index.js
module.exports = seed;
