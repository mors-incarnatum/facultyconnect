import { useMemo, useState } from 'react';
import { addDays, weekStartOf } from '../../utils/format.js';
import { countSlotsByDate, filterAgendaSlots, weekOverlapsScope } from '../../utils/calendarAgenda.js';
import useAgendaData from './useAgendaData.js';

function buildWeekDays(startIso) {
    return Array.from({ length: 7 }, function (_, index) { return addDays(startIso, index); });
}

export default function useAgendaViewModel({ today, weekStart, selectedDate, openSlots, recommendedSlots, facultyIds, getFaculty, onWeekStartChange, onSelectDate }) {
    const [displayMode, setDisplayMode] = useState('day');
    const [scope, setScope] = useState('all');
    const [sortBy, setSortBy] = useState('date');
    const [facultyFilter, setFacultyFilter] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [validFromDate, setValidFromDate] = useState('');
    const [validToDate, setValidToDate] = useState('');
    const [timeFilter, setTimeFilter] = useState('');
    const [selectedFacultyId, setSelectedFacultyId] = useState('');
    const [selectedDept, setSelectedDept] = useState('');
    const filters = useMemo(function () {
        return { scope, fromDate: validFromDate, toDate: validToDate, facultyFilter, timeFilter };
    }, [scope, validFromDate, validToDate, facultyFilter, timeFilter]);
    const data = useAgendaData({ today, weekStart, selectedDate, openSlots, recommendedSlots, facultyIds, getFaculty, filters });
    const { startThisWeek, endThisWeek, startNextWeek, weekDays, agendaFilters, agenda,
        groups, countThisWeek, countNextWeek, facultyOptions, nextAvailableDay } = data;
    const currentFacultyGroup = groups.byFaculty.find(function (group) { return group.faculty.id === selectedFacultyId; }) || groups.byFaculty[0] || null;
    const currentDeptGroup = groups.byDepartment.find(function (group) { return group.department === selectedDept; }) || groups.byDepartment[0] || null;
    const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);
    const isFiltered = Boolean(scope !== 'all' || sortBy !== 'date' || facultyFilter || timeFilter || fromDate || toDate);

    function handleClearFilters() {
        setScope('all'); setSortBy('date'); setFacultyFilter(''); setTimeFilter('');
        setFromDate(''); setToDate(''); setValidFromDate(''); setValidToDate('');
    }
    function updateDateRange(nextFrom, nextTo) {
        if (isValidDateRange(nextFrom, nextTo)) {
            setValidFromDate(nextFrom); setValidToDate(nextTo);
        }
    }
    function handleFromDateChange(value) {
        setFromDate(value);
        setScope('custom');
        updateDateRange(value, toDate);
    }
    function handleToDateChange(value) {
        setToDate(value);
        setScope('custom');
        updateDateRange(fromDate, value);
    }
    function ensureScopeAllowsWeek(targetDays) {
        if (weekOverlapsScope(targetDays, agendaFilters)) return groups.dateCounts;
        setScope('all'); setFromDate(''); setToDate('');
        const resetFilters = Object.assign({}, agendaFilters, { scope: 'all', fromDate: '', toDate: '' });
        return countSlotsByDate(filterAgendaSlots(openSlots, resetFilters));
    }
    function handleWeekNav(delta) {
        const nextStart = addDays(weekStart, delta * 7);
        const targetDays = buildWeekDays(nextStart);
        const effectiveCounts = ensureScopeAllowsWeek(targetDays);
        onWeekStartChange(nextStart);
        const firstAvailable = targetDays.find(function (day) { return (effectiveCounts.get(day) || 0) > 0; });
        onSelectDate(firstAvailable || targetDays[0]);
    }
    function handleJumpThisWeek() {
        const targetDays = buildWeekDays(startThisWeek);
        const effectiveCounts = ensureScopeAllowsWeek(targetDays);
        onWeekStartChange(startThisWeek);
        const firstAvailable = targetDays.find(function (day) { return (effectiveCounts.get(day) || 0) > 0 && day >= today; });
        onSelectDate(firstAvailable || today);
    }
    function handleStepDay(delta) {
        const target = addDays(selectedDate, delta);
        onSelectDate(target);
        if (!weekDays.includes(target)) {
            const nextStart = weekStartOf(target);
            ensureScopeAllowsWeek(buildWeekDays(nextStart));
            onWeekStartChange(nextStart);
        }
    }
    function handleJumpToDay(target) {
        if (target.resetsFilters) handleClearFilters();
        onSelectDate(target.date);
        if (!weekDays.includes(target.date)) onWeekStartChange(weekStartOf(target.date));
    }
    const handleScopeChange = createScopeChangeHandler({ setScope, setFromDate, setToDate, setValidFromDate,
        setValidToDate, weekStart, startThisWeek, endThisWeek, startNextWeek, today, openSlots,
        onWeekStartChange, onSelectDate });

    return { displayMode, setDisplayMode, scope, sortBy, setSortBy, facultyFilter, setFacultyFilter,
        fromDate, toDate, handleFromDateChange, handleToDateChange, timeFilter, setTimeFilter,
        setSelectedFacultyId, setSelectedDept, weekDays, agenda, groups, countThisWeek, countNextWeek,
        facultyOptions, nextAvailableDay, currentFacultyGroup, currentDeptGroup, invalidRange, isFiltered,
        handleClearFilters, handleWeekNav, handleJumpThisWeek, handleStepDay, handleJumpToDay,
        handleScopeChange };
}

function isValidDateRange(fromDate, toDate) {
    if (!fromDate || !toDate) {
        return true;
    }
    return fromDate <= toDate;
}

function createScopeChangeHandler(context) {
    return function handleScopeChange(nextScope) {
        context.setScope(nextScope);
        clearCustomRangeWhenLeaving(context, nextScope);
        selectScopeWeek(context, nextScope);
    };
}

function clearCustomRangeWhenLeaving(context, scope) {
    if (scope === 'custom') return;
    context.setFromDate(''); context.setToDate('');
    context.setValidFromDate(''); context.setValidToDate('');
}

function selectScopeWeek(context, scope) {
    if (scope === 'this-week' && context.weekStart !== context.startThisWeek) {
        const days = buildWeekDays(context.startThisWeek);
        context.onWeekStartChange(context.startThisWeek);
        const firstOpen = findOpenInWeek(context.openSlots, context.startThisWeek, context.endThisWeek);
        let fallbackDate = context.startThisWeek;
        if (days.includes(context.today)) {
            fallbackDate = context.today;
        }
        context.onSelectDate(firstOpen || fallbackDate);
    } else if (scope === 'next-week' && context.weekStart !== context.startNextWeek) {
        context.onWeekStartChange(context.startNextWeek);
        context.onSelectDate(findOpenInWeek(context.openSlots, context.startNextWeek, addDays(context.startNextWeek, 6)) || context.startNextWeek);
    }
}

function findOpenInWeek(openSlots, start, end) {
    return openSlots.find(function (slot) { return slot.date >= start && slot.date <= end; })?.date;
}
