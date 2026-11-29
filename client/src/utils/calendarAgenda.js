import { ACTIVE } from './presentation.js';

export const PERIODS = {
    morning: { label: 'Morning · before noon', times: ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30'] },
    afternoon: { label: 'Afternoon / evening · noon onwards', times: ['13:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'] },
};

export const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function inPeriod(slot, period) {
    return period === 'morning' ? slot.start < '12:00' : slot.start >= '12:00';
}

export function shortFacultyName(faculty) {
    const raw = typeof faculty === 'string' ? faculty : (faculty?.name || '');
    return raw.replace(/^(Dr\.|Prof\.)\s*/, '') || 'Faculty';
}

export function safeFaculty(faculty, fallbackId) {
    if (faculty && faculty.id) {
        return faculty;
    }
    return {
        id: fallbackId || 'unknown',
        name: faculty?.name || 'Faculty',
        pronouns: faculty?.pronouns || '',
        rank: faculty?.rank || '',
        department: faculty?.department || 'Other',
        avatar: faculty?.avatar,
        photo: faculty?.photo,
    };
}

function compareSlotStart(a, b) {
    return a.start.localeCompare(b.start);
}

function compareFacultyEntryByTime(a, b) {
    const timeDiff = (a.slots[0]?.start || '').localeCompare(b.slots[0]?.start || '');
    if (timeDiff !== 0) {
        return timeDiff;
    }
    return (a.faculty?.name || '').localeCompare(b.faculty?.name || '');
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
            return facultySet.has(slot.facultyId) && isAvailable(slot);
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

function matchesDateScope(date, filters) {
    if (filters.scope === 'this-week') {
        return date >= filters.startThisWeek && date <= filters.endThisWeek;
    }
    if (filters.scope === 'next-week') {
        return date >= filters.startNextWeek && date <= filters.endNextWeek;
    }
    if (filters.scope === 'custom') {
        if (filters.fromDate && date < filters.fromDate) {
            return false;
        }
        if (filters.toDate && date > filters.toDate) {
            return false;
        }
    }
    return true;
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

export function buildWeekGridCells(slots, appointments, facultyIds, days, studentId, isAvailable) {
    const facultySet = new Set(facultyIds || []);
    const daySet = new Set(days || []);
    const activeBySlot = new Map();
    for (const appointment of appointments || []) {
        if (ACTIVE.includes(appointment.status) && !activeBySlot.has(appointment.slotId)) {
            activeBySlot.set(appointment.slotId, appointment);
        }
    }

    const cells = {};
    for (const slot of slots || []) {
        if (!facultySet.has(slot.facultyId) || !daySet.has(slot.date)) {
            continue;
        }
        const holder = activeBySlot.get(slot.id) || null;
        if (!holder && !isAvailable(slot)) {
            continue;
        }
        const type = holder && holder.studentId === studentId ? 'own' : holder ? 'reserved' : 'open';
        const key = `${slot.date}|${slot.start}`;
        if (!cells[key]) {
            cells[key] = [];
        }
        cells[key].push({ type, slot, appt: holder });
    }
    return cells;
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
        if (facultySet.has(slot.facultyId) && daySet.has(slot.date) && inPeriod(slot, period)) {
            timeSet.add(slot.start);
        }
    }
    return Array.from(timeSet).sort();
}

export function weekOverlapsScope(weekDays, filters) {
    if (filters.scope === 'all') {
        return true;
    }
    return weekDays.some(function (day) {
        return matchesDateScope(day, filters);
    });
}
