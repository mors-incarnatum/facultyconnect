import { ACTIVE } from './presentation.js';

export const PERIODS = {
    morning: { label: 'Morning · before noon', times: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30'] },
    afternoon: { label: 'Afternoon / evening · noon onwards', times: ['13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'] },
};

export const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function inPeriod(slot, period) {
    if (period === 'morning') {
        return slot.start < '12:00';
    }
    return slot.start >= '12:00';
}

export function shortFacultyName(faculty) {
    let raw = faculty?.name || '';
    if (typeof faculty === 'string') {
        raw = faculty;
    }
    return raw.replace(/^(Dr\.|Prof\.)\s*/, '') || 'Faculty';
}

export function safeFaculty(faculty, fallbackId) {
    if (faculty && faculty.id) {
        return faculty;
    }
    return buildSafeFaculty(faculty, fallbackId);
}

function buildSafeFaculty(faculty, fallbackId) {
    const details = faculty || {};
    return {
        id: fallbackId || 'unknown',
        name: details.name || 'Faculty',
        pronouns: details.pronouns || '',
        rank: details.rank || '',
        department: details.department || 'Other',
        avatar: details.avatar,
        photo: details.photo,
    };
}

function compareSlotStart(a, b) {
    return a.start.localeCompare(b.start);
}

function compareFacultyEntryByTime(a, b) {
    return compareStringWithTieBreak(
        a.slots[0]?.start,
        b.slots[0]?.start,
        a.faculty?.name,
        b.faculty?.name,
    );
}

function compareStringWithTieBreak(primaryA, primaryB, secondaryA, secondaryB) {
    const primary = (primaryA || '').localeCompare(primaryB || '');
    return primary || (secondaryA || '').localeCompare(secondaryB || '');
}

function mapDateEntries(dateMap) {
    return Array.from(dateMap.entries())
        .map(function ([date, dateSlots]) {
            return {
                date,
                slots: dateSlots.slice().sort(compareSlotStart),
            };
        })
        .sort(function (a, b) {
            return a.date.localeCompare(b.date);
        });
}

export function getOpenSlots(slots, facultyIds, isAvailable, getFaculty) {
    const facultySet = new Set(facultyIds || []);
    return (slots || [])
        .filter(function (slot) {
            return isOpenForFaculty(slot, facultySet, isAvailable);
        })
        .sort(function (a, b) {
            const diff = (a.date + a.start).localeCompare(b.date + b.start);
            if (diff !== 0) {
                return diff;
            }
            const nameA = getFaculty(a.facultyId)?.name || '';
            const nameB = getFaculty(b.facultyId)?.name || '';
            return nameA.localeCompare(nameB);
        });
}

function isOpenForFaculty(slot, facultySet, isAvailable) {
    return facultySet.has(slot.facultyId) && isAvailable(slot);
}

function matchesDateScope(date, filters) {
    return matchesPresetWeek(date, filters) && matchesCustomRange(date, filters);
}

function matchesPresetWeek(date, filters) {
    if (filters.scope === 'this-week') return isDateInRange(date, filters.startThisWeek, filters.endThisWeek);
    if (filters.scope === 'next-week') return isDateInRange(date, filters.startNextWeek, filters.endNextWeek);
    return true;
}

function matchesCustomRange(date, filters) {
    if (filters.fromDate && date < filters.fromDate) {
        return false;
    }
    if (filters.toDate && date > filters.toDate) {
        return false;
    }
    return true;
}

function isDateInRange(date, start, end) {
    return date >= start && date <= end;
}

export function filterAgendaSlots(openSlots, filters) {
    return openSlots.filter(function (slot) {
        if (!matchesDateScope(slot.date, filters)) {
            return false;
        }
        if (filters.facultyFilter && slot.facultyId !== filters.facultyFilter) {
            return false;
        }
        if (filters.timeFilter && !inPeriod(slot, filters.timeFilter)) {
            return false;
        }
        return true;
    });
}

export function countSlotsByDate(slots) {
    const map = new Map();
    for (const slot of slots) {
        map.set(slot.date, (map.get(slot.date) || 0) + 1);
    }
    return map;
}

export function countSlotsInRange(slots, startIso, endIso) {
    let total = 0;
    for (const slot of slots) {
        if (slot.date >= startIso && slot.date <= endIso) {
            total += 1;
        }
    }
    return total;
}

export function groupDaySlotsByFaculty(daySlots, getFaculty) {
    const fMap = new Map();
    for (const slot of daySlots) {
        if (!fMap.has(slot.facultyId)) {
            fMap.set(slot.facultyId, {
                faculty: safeFaculty(getFaculty(slot.facultyId), slot.facultyId),
                slots: [],
            });
        }
        fMap.get(slot.facultyId).slots.push(slot);
    }
    return Array.from(fMap.values())
        .map(function (entry) {
            entry.slots.sort(compareSlotStart);
            return entry;
        })
        .sort(compareFacultyEntryByTime);
}

export function groupSlotsByDate(agenda, getFaculty) {
    const dateMap = new Map();
    for (const slot of agenda) {
        if (!dateMap.has(slot.date)) {
            dateMap.set(slot.date, []);
        }
        dateMap.get(slot.date).push(slot);
    }
    return Array.from(dateMap.entries())
        .sort(function ([dateA], [dateB]) {
            return dateA.localeCompare(dateB);
        })
        .map(function ([date, daySlots]) {
            return {
                date,
                count: daySlots.length,
                facultyList: groupDaySlotsByFaculty(daySlots, getFaculty),
            };
        });
}

export function groupSlotsByFaculty(agenda, getFaculty) {
    const fMap = new Map();
    for (const slot of agenda) {
        if (!fMap.has(slot.facultyId)) {
            fMap.set(slot.facultyId, {
                faculty: safeFaculty(getFaculty(slot.facultyId), slot.facultyId),
                dateMap: new Map(),
                count: 0,
            });
        }
        const entry = fMap.get(slot.facultyId);
        entry.count += 1;
        if (!entry.dateMap.has(slot.date)) {
            entry.dateMap.set(slot.date, []);
        }
        entry.dateMap.get(slot.date).push(slot);
    }

    return Array.from(fMap.values())
        .sort(function (a, b) {
            return a.faculty.name.localeCompare(b.faculty.name);
        })
        .map(function (entry) {
            return {
                faculty: entry.faculty,
                count: entry.count,
                dates: mapDateEntries(entry.dateMap),
            };
        });
}

export function groupSlotsByDepartment(agenda, getFaculty) {
    const deptMap = new Map();
    for (const slot of agenda) {
        const faculty = safeFaculty(getFaculty(slot.facultyId), slot.facultyId);
        const dept = faculty.department || 'Other';
        if (!deptMap.has(dept)) {
            deptMap.set(dept, []);
        }
        deptMap.get(dept).push(slot);
    }

    return Array.from(deptMap.entries())
        .sort(function ([deptA], [deptB]) {
            return deptA.localeCompare(deptB);
        })
        .map(function ([department, deptSlots]) {
            const facultyList = groupSlotsByFaculty(deptSlots, getFaculty);
            return {
                department,
                facultyList,
                totalDeptSlots: deptSlots.length,
            };
        });
}

export function findNextAvailableDay(agenda, openSlots, selectedDate) {
    const filteredMatch = agenda.find(function (slot) {
        return slot.date > selectedDate;
    }) || agenda.find(function (slot) {
        return slot.date !== selectedDate;
    });
    if (filteredMatch) {
        const count = agenda.filter(function (slot) {
            return slot.date === filteredMatch.date;
        }).length;
        return { date: filteredMatch.date, count, resetsFilters: false };
    }

    const unfilteredMatch = openSlots.find(function (slot) {
        return slot.date > selectedDate;
    }) || openSlots.find(function (slot) {
        return slot.date !== selectedDate;
    });
    if (!unfilteredMatch) {
        return null;
    }
    const count = openSlots.filter(function (slot) {
        return slot.date === unfilteredMatch.date;
    }).length;
    return { date: unfilteredMatch.date, count, resetsFilters: true };
}

export function findNextOpenSlot(openSlots, today) {
    return openSlots.find(function (slot) {
        return slot.date >= today;
    }) || openSlots[0] || null;
}

function isInCalendarScope(slot, facultySet, daySet) {
    return facultySet.has(slot.facultyId) && daySet.has(slot.date);
}

function classifyCalendarSlot(slot, appointment, studentId, isAvailable) {
    if (!appointment && !isAvailable(slot)) return null;
    let type = 'open';
    if (appointment) {
        if (appointment.studentId === studentId) {
            type = 'own';
        } else {
            type = 'reserved';
        }
    }
    return { type, slot, appt: appointment || null };
}

function appendCalendarCell({ cells, slot, appointment, studentId, isAvailable }) {
    const item = classifyCalendarSlot(slot, appointment, studentId, isAvailable);
    if (!item) return;
    const key = `${slot.date}|${slot.start}`;
    if (!cells[key]) cells[key] = [];
    cells[key].push(item);
}

function getActiveAppointmentsBySlot(appointments) {
    const activeBySlot = new Map();
    for (const appointment of appointments || []) {
        if (ACTIVE.includes(appointment.status) && !activeBySlot.has(appointment.slotId)) {
            activeBySlot.set(appointment.slotId, appointment);
        }
    }
    return activeBySlot;
}

export function buildWeekGridCells({ slots, appointments, facultyIds, days, studentId, isAvailable }) {
    const facultySet = new Set(facultyIds || []);
    const daySet = new Set(days || []);
    const cells = {};

    // Resolve appointments first, then classify each scoped slot in input
    // order. An occupied slot skips its availability check, while other
    // faculty at the same date|start retain their entries and order.
    const activeBySlot = getActiveAppointmentsBySlot(appointments);
    for (const slot of slots || []) {
        if (isInCalendarScope(slot, facultySet, daySet)) {
            const appointment = activeBySlot.get(slot.id) || null;
            appendCalendarCell({ cells, slot, appointment, studentId, isAvailable });
        }
    }
    return cells;
}

export function buildClassMeetingsByDay(enrolledSections, weekDates, getMeetings, getWeekday) {
    const byDate = new Map((weekDates || []).map(function (date) { return [date, []]; }));
    const byWeekday = new Map((weekDates || []).map(function (date) {
        return [getWeekday(date), byDate.get(date)];
    }));

    (enrolledSections || []).forEach(function (section) {
        (getMeetings(section) || []).forEach(function (meeting, index) {
            addValidClassMeeting(byWeekday, section, meeting, index);
        });
    });
    byDate.forEach(function (entries) {
        entries.sort(function (a, b) { return a.meeting.start.localeCompare(b.meeting.start); });
    });
    return byDate;
}

function addValidClassMeeting(byWeekday, section, meeting, index) {
    if (!hasValidMeetingTime(meeting)) return;
    byWeekday.get(meeting.day)?.push({ key: `${section.id}-${index}`, section, meeting });
}

function hasValidMeetingTime(meeting) {
    return Boolean(meeting?.start && meeting.end && meeting.start < meeting.end);
}

export function deriveWeekGrid({ days, times, cells, classMeetingsByDay, period }) {
    const classCounts = { morning: 0, afternoon: 0 };
    const columns = (days || []).map(function (day) {
        return { day, events: deriveDayEvents({ day, times, cells, classMeetingsByDay, period, classCounts }) };
    });
    return { columns, classCounts };
}

function deriveDayEvents({ day, times, cells, classMeetingsByDay, period, classCounts }) {
    const events = deriveClassEvents(day, classMeetingsByDay, period, classCounts);
    appendSlotEvents(events, day, times, cells);
    return events.sort(function (a, b) { return a.start.localeCompare(b.start); });
}

function deriveClassEvents(day, classMeetingsByDay, period, classCounts) {
    return (classMeetingsByDay?.get(day) || []).filter(function ({ meeting }) {
        const shown = meetingMatchesPeriod(meeting, period);
        countMeetingPeriods(meeting, classCounts);
        return shown;
    }).map(function (entry) {
        return { ...entry, start: entry.meeting.start };
    });
}

function countMeetingPeriods(meeting, classCounts) {
    if (meeting.start < '12:00') classCounts.morning += 1;
    if (meeting.end > '12:00') classCounts.afternoon += 1;
}

function meetingMatchesPeriod(meeting, period) {
    if (period === 'morning') {
        return meeting.start < '12:00';
    }
    return meeting.end > '12:00';
}

function appendSlotEvents(events, day, times, cells) {
    (times || []).forEach(function (time) {
        const items = cells?.[`${day}|${time}`];
        if (items?.length) events.push({ key: time, start: time, items });
    });
}

function meetingPeriod(meeting) {
    if (meeting.start < '12:00') return 'morning';
    return 'afternoon';
}

export function deriveAgendaGroups(agenda, selectedDate, getFaculty) {
    const byDate = groupSlotsByDate(agenda, getFaculty);
    const byFaculty = groupSlotsByFaculty(agenda, getFaculty);
    const byDepartment = groupSlotsByDepartment(agenda, getFaculty);
    const dateCounts = countSlotsByDate(agenda);
    const selectedDaySlots = agenda.filter(function (slot) { return slot.date === selectedDate; });
    return {
        byDate,
        byFaculty,
        byDepartment,
        dateCounts,
        selectedDaySlots,
        selectedDayFaculty: groupDaySlotsByFaculty(selectedDaySlots, getFaculty),
    };
}

export function countOpenByPeriod(openSlots, days) {
    const daySet = new Set(days || []);
    const counts = { morning: 0, afternoon: 0 };
    for (const slot of openSlots) {
        if (!daySet.has(slot.date)) {
            continue;
        }
        if (inPeriod(slot, 'morning')) {
            counts.morning += 1;
        } else {
            counts.afternoon += 1;
        }
    }
    return counts;
}

export function getPeriodTimes(slots, facultyIds, days, period) {
    const facultySet = new Set(facultyIds || []);
    const daySet = new Set(days || []);
    const timeSet = new Set(PERIODS[period].times);
    for (const slot of slots || []) {
        if (isPeriodSlot(slot, facultySet, daySet, period)) {
            timeSet.add(slot.start);
        }
    }
    return Array.from(timeSet).sort();
}

function isPeriodSlot(slot, facultySet, daySet, period) {
    if (!facultySet.has(slot.facultyId)) {
        return false;
    }
    if (!daySet.has(slot.date)) {
        return false;
    }
    return inPeriod(slot, period);
}

export function weekOverlapsScope(weekDays, filters) {
    if (filters.scope === 'all') {
        return true;
    }
    return weekDays.some(function (day) {
        return matchesDateScope(day, filters);
    });
}
