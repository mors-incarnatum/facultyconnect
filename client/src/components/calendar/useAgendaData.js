import { useMemo } from 'react';
import { addDays, weekStartOf } from '../../utils/format.js';
import { countSlotsInRange, deriveAgendaGroups, filterAgendaSlots, findNextAvailableDay } from '../../utils/calendarAgenda.js';

function buildWeekDays(startIso) {
    return Array.from({ length: 7 }, function (_, index) { return addDays(startIso, index); });
}

export default function useAgendaData({ today, weekStart, selectedDate, openSlots, recommendedSlots, facultyIds, getFaculty, filters }) {
    const startThisWeek = useMemo(function () { return weekStartOf(today); }, [today]);
    const endThisWeek = useMemo(function () { return addDays(startThisWeek, 6); }, [startThisWeek]);
    const startNextWeek = useMemo(function () { return addDays(startThisWeek, 7); }, [startThisWeek]);
    const endNextWeek = useMemo(function () { return addDays(startThisWeek, 13); }, [startThisWeek]);
    const weekDays = useMemo(function () { return buildWeekDays(weekStart); }, [weekStart]);
    const agendaFilters = useMemo(function () {
        return { ...filters, startThisWeek, endThisWeek, startNextWeek, endNextWeek };
    }, [filters, startThisWeek, endThisWeek, startNextWeek, endNextWeek]);
    const agenda = useMemo(function () { return filterAgendaSlots(openSlots, agendaFilters); }, [openSlots, agendaFilters]);
    const groups = useMemo(function () { return deriveAgendaGroups(agenda, selectedDate, getFaculty); }, [agenda, selectedDate, getFaculty]);
    const countThisWeek = useMemo(function () { return countSlotsInRange(openSlots, startThisWeek, endThisWeek); }, [openSlots, startThisWeek, endThisWeek]);
    const countNextWeek = useMemo(function () { return countSlotsInRange(openSlots, startNextWeek, endNextWeek); }, [openSlots, startNextWeek, endNextWeek]);
    const facultyOptions = useMemo(function () {
        return (facultyIds || []).map(function (id) { return getFaculty(id); }).filter(Boolean)
            .sort(function (a, b) { return a.name.localeCompare(b.name); });
    }, [facultyIds, getFaculty]);
    const recommendedIds = useMemo(function () { return new Set(recommendedSlots.map(function (slot) { return slot.id; })); }, [recommendedSlots]);
    const recommendedAgenda = useMemo(function () { return agenda.filter(function (slot) { return recommendedIds.has(slot.id); }); }, [agenda, recommendedIds]);
    const nextAvailableDay = useMemo(function () {
        return findNextAvailableDay(recommendedAgenda, recommendedSlots, selectedDate);
    }, [recommendedAgenda, recommendedSlots, selectedDate]);
    return { startThisWeek, endThisWeek, startNextWeek, endNextWeek, weekDays, agendaFilters,
        agenda, groups, countThisWeek, countNextWeek, facultyOptions, nextAvailableDay };
}
