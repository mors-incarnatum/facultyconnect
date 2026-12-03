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
    return pair ? pair.days.slice() : [];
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
    return pair ? pair.label : String(value || '');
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
    return match ? match.label : String(value || '');
}

export function normalizeClassRow(raw) {
    const row = raw && typeof raw === 'object' ? raw : {};
    return {
        courseCode: typeof row.courseCode === 'string' ? row.courseCode.trim().toUpperCase() : '',
        section: typeof row.section === 'string' ? row.section.trim().toUpperCase() : '',
        meetingDays: typeof row.meetingDays === 'string' ? row.meetingDays.trim().toUpperCase() : '',
        startTime: typeof row.startTime === 'string' ? row.startTime.trim() : '',
        endTime: typeof row.endTime === 'string' ? row.endTime.trim() : '',
        mode: typeof row.mode === 'string' ? row.mode.trim().toLowerCase() : '',
        campus: typeof row.campus === 'string' ? row.campus.trim() : '',
        room: typeof row.room === 'string' ? row.room.trim() : '',
    };
}

export function validateSingleClassRow(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return 'Enter valid details for each class.';
    }
    const row = normalizeClassRow(raw);
    if (!row.courseCode || row.courseCode.length > 24) {
        return 'Enter a course code (1 to 24 characters).';
    }
    if (!row.section || row.section.length > 24) {
        return 'Enter a section (1 to 24 characters).';
    }
    if (!MEETING_DAY_PAIRS.some(function (pair) { return pair.value === row.meetingDays; })) {
        return 'Choose MH or TF for the meeting day.';
    }
    if (!findClassInterval(row.startTime, row.endTime)) {
        return 'Choose one of the listed time intervals.';
    }
    if (!CLASS_MODALITIES.some(function (item) { return item.value === row.mode; })) {
        return 'Choose In person or Online for the modality.';
    }
    if (!CAMPUSES.includes(row.campus)) {
        return 'Choose Manila or Laguna for the campus.';
    }
    if (!row.room || row.room.length > 60) {
        return 'Enter a room or meeting place (1 to 60 characters).';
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
    const seen = new Set();
    for (let i = 0; i < rows.length; i += 1) {
        const err = validateSingleClassRow(rows[i]);
        if (err) {
            return err;
        }
        const normalized = normalizeClassRow(rows[i]);
        const key = `${normalized.courseCode}::${normalized.section}`;
        if (seen.has(key)) {
            return 'That course code and section are already listed.';
        }
        seen.add(key);
    }
    for (let i = 0; i < rows.length; i += 1) {
        const conflict = findClassScheduleConflict(
            rows[i],
            rows.slice(i + 1)
        );
        if (conflict) {
            return conflict.message;
        }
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
    const seenCodes = new Set();
    for (let i = 0; i < sections.length; i += 1) {
        const sec = sections[i];
        const code = sec && typeof sec.courseCode === 'string' ? sec.courseCode.trim().toUpperCase() : '';
        if (!code) {
            return 'Each selected section must have a course code.';
        }
        if (seenCodes.has(code)) {
            return `You can only select one section for ${code}.`;
        }
        seenCodes.add(code);
    }
    for (let i = 0; i < sections.length; i += 1) {
        const conflict = findClassScheduleConflict(sections[i], sections.slice(i + 1));
        if (conflict) {
            return conflict.message;
        }
    }
    return '';
}

export function hasDistinctCourseName(section) {
    return Boolean(
        section
        && typeof section.courseName === 'string'
        && section.courseName.trim()
        && section.courseName.trim().toUpperCase() !== String(section.courseCode || '').trim().toUpperCase()
    );
}

export function findClassScheduleConflict(candidate, existingEntries) {
    const first = unwrapScheduleEntry(candidate);
    if (!first || !Array.isArray(existingEntries)) {
        return null;
    }

    const firstMeetings = getScheduleMeetings(first);
    for (let i = 0; i < existingEntries.length; i += 1) {
        const second = unwrapScheduleEntry(existingEntries[i]);
        if (!second) {
            continue;
        }
        const secondMeetings = getScheduleMeetings(second);
        for (let firstIndex = 0; firstIndex < firstMeetings.length; firstIndex += 1) {
            const firstMeeting = firstMeetings[firstIndex];
            for (let secondIndex = 0; secondIndex < secondMeetings.length; secondIndex += 1) {
                const secondMeeting = secondMeetings[secondIndex];
                if (firstMeeting.day !== secondMeeting.day
                    || !firstMeeting.start || !firstMeeting.end
                    || !secondMeeting.start || !secondMeeting.end
                    || firstMeeting.start >= secondMeeting.end
                    || secondMeeting.start >= firstMeeting.end) {
                    continue;
                }
                const overlapStart = firstMeeting.start > secondMeeting.start
                    ? firstMeeting.start
                    : secondMeeting.start;
                const overlapEnd = firstMeeting.end < secondMeeting.end
                    ? firstMeeting.end
                    : secondMeeting.end;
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
        }
    }
    return null;
}

function unwrapScheduleEntry(entry) {
    return entry && entry.rawSection ? entry.rawSection : entry;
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

export function courseSectionToClassEntry(sec) {
    if (!sec || typeof sec !== 'object') {
        return null;
    }
    const base = {
        id: sec.id || '',
        courseCode: String(sec.courseCode || '').trim().toUpperCase(),
        courseName: String(sec.courseName || '').trim(),
        section: String(sec.section || '').trim().toUpperCase(),
        facultyId: sec.facultyId || '',
    };

    const meetings = Array.isArray(sec.meetings) ? sec.meetings : [];

    if (meetings.length === 2) {
        const meetingDays = meetingPairFromDays(meetings.map(function (m) { return m.day; }));
        const first = meetings[0];
        const second = meetings[1];
        const interval = first && second && first.start === second.start && first.end === second.end
            ? findClassInterval(first.start, first.end)
            : null;
        const firstMode = first && (first.mode || 'in-person');
        const secondMode = second && (second.mode || 'in-person');
        const sameMode = Boolean(firstMode) && firstMode === secondMode && CLASS_MODALITIES.some(function (m) { return m.value === firstMode; });
        const sameCampus = Boolean(first && second && first.campus && first.campus === second.campus && CAMPUSES.includes(first.campus));
        const firstRoom = first && typeof first.room === 'string' ? first.room.trim() : '';
        const secondRoom = second && typeof second.room === 'string' ? second.room.trim() : '';
        const sameRoom = Boolean(firstRoom) && firstRoom === secondRoom;

        if (meetingDays && interval && sameMode && sameCampus && sameRoom) {
            return Object.assign({}, base, {
                editable: true,
                meetingDays: meetingDays,
                startTime: interval.start,
                endTime: interval.end,
                mode: firstMode,
                campus: first.campus,
                room: firstRoom,
            });
        }
    }

    return null;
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
