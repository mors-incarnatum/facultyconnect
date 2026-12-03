// Shared class schedule policy, DLSU grid intervals, and pure helpers for browser and server.

export const CURRENT_TERM = 'Term 1, AY 2026–2027';

export const DEPARTMENTS = [
    'Software Technology',
    'Information Technology',
    'Computer Technology',
];

export const CAMPUSES = ['Manila', 'Laguna'];

export const YEAR_LEVELS = [
    '1st year',
    '2nd year',
    '3rd year',
    '4th year',
    '5th year or above',
];

export const AVATAR_PRESETS = ['Initials', 'Green monogram', 'Blue monogram'];

export const MAX_CLASS_ROWS = 15;

export const MEETING_DAY_PAIRS = [
    { value: 'MH', label: 'MH (Monday / Thursday)', days: ['Monday', 'Thursday'] },
    { value: 'TF', label: 'TF (Tuesday / Friday)', days: ['Tuesday', 'Friday'] },
];

export const CLASS_MODALITIES = [
    { value: 'in-person', label: 'In person' },
    { value: 'online', label: 'Online' },
];

export const CLASS_INTERVALS = [
    { start: '07:30', end: '09:00', value: '07:30|09:00', label: '0730–0900' },
    { start: '09:15', end: '10:45', value: '09:15|10:45', label: '0915–1045' },
    { start: '11:00', end: '12:30', value: '11:00|12:30', label: '1100–1230' },
    { start: '12:45', end: '14:15', value: '12:45|14:15', label: '1245–1415' },
    { start: '14:30', end: '16:00', value: '14:30|16:00', label: '1430–1600' },
    { start: '16:15', end: '17:45', value: '16:15|17:45', label: '1615–1745' },
    { start: '18:00', end: '19:30', value: '18:00|19:30', label: '1800–1930' },
    { start: '19:45', end: '21:15', value: '19:45|21:15', label: '1945–2115' },
];

export function findClassInterval(startTime, endTime) {
    return CLASS_INTERVALS.find(function (item) {
        return item.start === startTime && item.end === endTime;
    }) || null;
}

export function findIntervalByValue(intervalValue) {
    return CLASS_INTERVALS.find(function (item) {
        return item.value === intervalValue;
    }) || null;
}

export function daysForMeetingPair(meetingDays) {
    const pair = MEETING_DAY_PAIRS.find(function (item) {
        return item.value === meetingDays;
    });
    if (!pair) {
        return [];
    }
    return pair.days.slice();
}

export function meetingPairFromDays(days) {
    if (!Array.isArray(days) || days.length !== 2) {
        return '';
    }
    const set = new Set(days);
    if (set.size !== 2) {
        return '';
    }
    if (set.has('Monday') && set.has('Thursday')) {
        return 'MH';
    }
    if (set.has('Tuesday') && set.has('Friday')) {
        return 'TF';
    }
    return '';
}

export function meetingDayLabel(value) {
    const pair = MEETING_DAY_PAIRS.find(function (item) {
        return item.value === value;
    });
    if (pair) {
        return pair.label;
    }
    return String(value || '');
}

export function formatCompactInterval(startTime, endTime) {
    if (!startTime || !endTime) {
        return '';
    }
    return `${String(startTime).replace(':', '')}–${String(endTime).replace(':', '')}`;
}

export function modalityLabel(value) {
    const match = CLASS_MODALITIES.find(function (item) {
        return item.value === value;
    });
    if (match) {
        return match.label;
    }
    return String(value || '');
}

function trimText(value) {
    if (typeof value !== 'string') {
        return '';
    }
    return value.trim();
}

function trimUpper(value) {
    return trimText(value).toUpperCase();
}

function trimLower(value) {
    return trimText(value).toLowerCase();
}

function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function hasLengthWithin(value, max) {
    return Boolean(value && value.length <= max);
}

function hasMatchingOption(options, value) {
    return options.some((item) => item.value === value);
}

export function normalizeClassRow(raw) {
    let row = {};
    if (raw && typeof raw === 'object') {
        row = raw;
    }
    return {
        courseCode: trimUpper(row.courseCode),
        section: trimUpper(row.section),
        meetingDays: trimUpper(row.meetingDays),
        startTime: trimText(row.startTime),
        endTime: trimText(row.endTime),
        mode: trimLower(row.mode),
        campus: trimText(row.campus),
        room: trimText(row.room),
    };
}

function classRowValidationRules(row) {
    return [
        [!hasLengthWithin(row.courseCode, 24), 'Enter a course code (1 to 24 characters).'],
        [!hasLengthWithin(row.section, 24), 'Enter a section (1 to 24 characters).'],
        [!hasMatchingOption(MEETING_DAY_PAIRS, row.meetingDays), 'Choose MH or TF for the meeting day.'],
        [!findClassInterval(row.startTime, row.endTime), 'Choose one of the listed time intervals.'],
        [!hasMatchingOption(CLASS_MODALITIES, row.mode), 'Choose In person or Online for the modality.'],
        [!CAMPUSES.includes(row.campus), 'Choose Manila or Laguna for the campus.'],
        [!hasLengthWithin(row.room, 60), 'Enter a room or meeting place (1 to 60 characters).'],
    ];
}

export function validateSingleClassRow(raw) {
    if (!isPlainObject(raw)) {
        return 'Enter valid details for each class.';
    }
    const row = normalizeClassRow(raw);
    const failed = classRowValidationRules(row).find(([invalid]) => invalid);
    if (!failed) {
        return '';
    }
    return failed[1];
}

function findDuplicateClassRowError(rows) {
    const seen = new Set();
    for (const raw of rows) {
        const err = validateSingleClassRow(raw);
        if (err) {
            return err;
        }
        const normalized = normalizeClassRow(raw);
        const key = `${normalized.courseCode}::${normalized.section}`;
        if (seen.has(key)) {
            return 'That course code and section are already listed.';
        }
        seen.add(key);
    }
    return '';
}

function findFirstListConflict(entries) {
    for (let i = 0; i < entries.length; i += 1) {
        const conflict = findClassScheduleConflict(entries[i], entries.slice(i + 1));
        if (conflict) {
            return conflict.message;
        }
    }
    return '';
}

export function validateClassRows(rows) {
    if (rows === undefined) {
        return '';
    }
    if (!Array.isArray(rows)) {
        return 'Use a valid list of classes.';
    }
    if (rows.length > MAX_CLASS_ROWS) {
        return `You can list at most ${MAX_CLASS_ROWS} classes.`;
    }
    return findDuplicateClassRowError(rows) || findFirstListConflict(rows);
}

function findDuplicateCourseCodeError(sections) {
    const seenCodes = new Set();
    for (const sec of sections) {
        const code = trimUpper(sec && sec.courseCode);
        if (!code) {
            return 'Each selected section must have a course code.';
        }
        if (seenCodes.has(code)) {
            return `You can only select one section for ${code}.`;
        }
        seenCodes.add(code);
    }
    return '';
}

export function validateSelectedSections(sections) {
    if (!Array.isArray(sections)) {
        return 'Use a valid list of sections.';
    }
    if (sections.length > MAX_CLASS_ROWS) {
        return `You can select at most ${MAX_CLASS_ROWS} sections.`;
    }
    return findDuplicateCourseCodeError(sections) || findFirstListConflict(sections);
}

export function hasDistinctCourseName(section) {
    return Boolean(
        section
        && typeof section.courseName === 'string'
        && section.courseName.trim()
        && section.courseName.trim().toUpperCase() !== String(section.courseCode || '').trim().toUpperCase()
    );
}

function hasTimeWindow(meeting) {
    return Boolean(meeting && meeting.start && meeting.end);
}

function meetingsOverlap(a, b) {
    if (!hasTimeWindow(a) || !hasTimeWindow(b)) {
        return false;
    }
    if (a.day !== b.day) {
        return false;
    }
    return a.start < b.end && b.start < a.end;
}

function formatConflictResult(first, second, firstMeeting, secondMeeting) {
    let overlapStart = secondMeeting.start;
    if (firstMeeting.start > secondMeeting.start) {
        overlapStart = firstMeeting.start;
    }
    let overlapEnd = secondMeeting.end;
    if (firstMeeting.end < secondMeeting.end) {
        overlapEnd = firstMeeting.end;
    }
    const firstLabel = `${first.courseCode || 'Class'} (${first.section || 'section'})`;
    const secondLabel = `${second.courseCode || 'Class'} (${second.section || 'section'})`;
    return {
        entry: second,
        day: firstMeeting.day,
        start: overlapStart,
        end: overlapEnd,
        message: `${firstLabel} overlaps ${secondLabel} on ${firstMeeting.day} (${overlapStart}–${overlapEnd}).`,
    };
}

function findPairMeetingConflict(first, second) {
    const firstMeetings = getScheduleMeetings(first);
    const secondMeetings = getScheduleMeetings(second);
    for (const firstMeeting of firstMeetings) {
        const match = secondMeetings.find((secondMeeting) => meetingsOverlap(firstMeeting, secondMeeting));
        if (match) {
            return formatConflictResult(first, second, firstMeeting, match);
        }
    }
    return null;
}

export function findClassScheduleConflict(candidate, existingEntries) {
    const first = unwrapScheduleEntry(candidate);
    if (!first || !Array.isArray(existingEntries)) {
        return null;
    }

    for (const rawEntry of existingEntries) {
        const second = unwrapScheduleEntry(rawEntry);
        if (!second) {
            continue;
        }
        const conflict = findPairMeetingConflict(first, second);
        if (conflict) {
            return conflict;
        }
    }
    return null;
}

function unwrapScheduleEntry(entry) {
    if (entry && entry.rawSection) {
        return entry.rawSection;
    }
    return entry;
}

function getScheduleMeetings(entry) {
    if (!entry || typeof entry !== 'object') {
        return [];
    }
    if (Array.isArray(entry.meetings) && entry.meetings.length) {
        return entry.meetings;
    }
    return buildMeetingsFromClassRow(entry);
}

function buildClassEntryBase(sec) {
    return {
        id: sec.id || '',
        courseCode: trimUpper(sec.courseCode),
        courseName: trimText(sec.courseName),
        section: trimUpper(sec.section),
        facultyId: sec.facultyId || '',
    };
}

function findSharedClassInterval(first, second) {
    if (!first || !second) {
        return null;
    }
    if (first.start !== second.start || first.end !== second.end) {
        return null;
    }
    return findClassInterval(first.start, first.end);
}

function resolveSharedMode(first, second) {
    const firstMode = (first && first.mode) || 'in-person';
    const secondMode = (second && second.mode) || 'in-person';
    if (firstMode === secondMode && hasMatchingOption(CLASS_MODALITIES, firstMode)) {
        return firstMode;
    }
    return '';
}

function resolveSharedCampus(first, second) {
    if (!first || !second) {
        return '';
    }
    if (first.campus !== second.campus) {
        return '';
    }
    if (!CAMPUSES.includes(first.campus)) {
        return '';
    }
    return first.campus;
}

function resolveSharedRoom(first, second) {
    const firstRoom = trimText(first && first.room);
    const secondRoom = trimText(second && second.room);
    if (firstRoom && firstRoom === secondRoom) {
        return firstRoom;
    }
    return '';
}

function extractUniformMeetingDetails(meetings) {
    if (meetings.length !== 2) {
        return null;
    }
    const meetingDays = meetingPairFromDays(meetings.map((m) => m.day));
    const [first, second] = meetings;
    const interval = findSharedClassInterval(first, second);
    const mode = resolveSharedMode(first, second);
    const campus = resolveSharedCampus(first, second);
    const room = resolveSharedRoom(first, second);
    if (![meetingDays, interval, mode, campus, room].every(Boolean)) {
        return null;
    }
    return {
        editable: true,
        meetingDays,
        startTime: interval.start,
        endTime: interval.end,
        mode,
        campus,
        room,
    };
}

export function courseSectionToClassEntry(sec) {
    if (!sec || typeof sec !== 'object') {
        return null;
    }
    let meetings = [];
    if (Array.isArray(sec.meetings)) {
        meetings = sec.meetings;
    }
    const details = extractUniformMeetingDetails(meetings);
    if (!details) {
        return null;
    }
    return Object.assign(buildClassEntryBase(sec), details);
}

export function buildMeetingsFromClassRow(raw) {
    const row = normalizeClassRow(raw);
    const days = daysForMeetingPair(row.meetingDays);
    return days.map(function (day) {
        return {
            day: day,
            start: row.startTime,
            end: row.endTime,
            mode: row.mode,
            campus: row.campus,
            room: row.room,
        };
    });
}
