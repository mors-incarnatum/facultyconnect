import { useMemo, useState } from 'react';
import { addDays, fmtShort, weekStartOf } from '../../utils/format.js';
import {
    countSlotsByDate,
    countSlotsInRange,
    filterAgendaSlots,
    findNextAvailableDay,
    groupDaySlotsByFaculty,
    groupSlotsByDate,
    groupSlotsByDepartment,
    groupSlotsByFaculty,
    weekOverlapsScope,
} from '../../utils/calendarAgenda.js';
import AgendaFilterBar from './AgendaFilterBar.jsx';
import AgendaDayView from './AgendaDayView.jsx';
import AgendaAllDaysView from './AgendaAllDaysView.jsx';
import CalendarClass from './CalendarClass.jsx';

function buildWeekDays(startIso) {
    return Array.from({ length: 7 }, function (_, index) {
        return addDays(startIso, index);
    });
}

export default function AgendaView({
    today,
    weekStart,
    selectedDate,
    openSlots,
    recommendedSlots = openSlots,
    facultyIds,
    pickedSlotId,
    getFaculty,
    onWeekStartChange,
    onSelectDate,
    onPick,
    classMeetingsByDay,
}) {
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

    const startThisWeek = useMemo(function () { return weekStartOf(today); }, [today]);
    const endThisWeek = useMemo(function () { return addDays(startThisWeek, 6); }, [startThisWeek]);
    const startNextWeek = useMemo(function () { return addDays(startThisWeek, 7); }, [startThisWeek]);
    const endNextWeek = useMemo(function () { return addDays(startThisWeek, 13); }, [startThisWeek]);

    const weekDays = useMemo(function () { return buildWeekDays(weekStart); }, [weekStart]);
    const classDays = weekDays.filter(function (date) { return classMeetingsByDay?.get(date)?.length; });
    const agendaFilters = useMemo(function () {
        return {
            scope,
            startThisWeek,
            endThisWeek,
            startNextWeek,
            endNextWeek,
            fromDate: validFromDate,
            toDate: validToDate,
            facultyFilter,
            timeFilter,
        };
    }, [scope, startThisWeek, endThisWeek, startNextWeek, endNextWeek, validFromDate, validToDate, facultyFilter, timeFilter]);

    const countThisWeek = useMemo(function () {
        return countSlotsInRange(openSlots, startThisWeek, endThisWeek);
    }, [openSlots, startThisWeek, endThisWeek]);
    const countNextWeek = useMemo(function () {
        return countSlotsInRange(openSlots, startNextWeek, endNextWeek);
    }, [openSlots, startNextWeek, endNextWeek]);

    const agenda = useMemo(function () {
        return filterAgendaSlots(openSlots, agendaFilters);
    }, [openSlots, agendaFilters]);
    const slotsByDate = useMemo(function () { return countSlotsByDate(agenda); }, [agenda]);

    const facultyOptions = useMemo(function () {
        return (facultyIds || [])
            .map(function (id) { return getFaculty(id); })
            .filter(Boolean)
            .sort(function (a, b) { return a.name.localeCompare(b.name); });
    }, [facultyIds, getFaculty]);

    const groupedByDate = useMemo(function () { return groupSlotsByDate(agenda, getFaculty); }, [agenda, getFaculty]);
    const groupedByFaculty = useMemo(function () { return groupSlotsByFaculty(agenda, getFaculty); }, [agenda, getFaculty]);
    const groupedByDept = useMemo(function () { return groupSlotsByDepartment(agenda, getFaculty); }, [agenda, getFaculty]);

    const activeDaySlots = useMemo(function () {
        return agenda.filter(function (slot) { return slot.date === selectedDate; });
    }, [agenda, selectedDate]);
    const activeDayFaculty = useMemo(function () {
        return groupDaySlotsByFaculty(activeDaySlots, getFaculty);
    }, [activeDaySlots, getFaculty]);
    const nextAvailableDay = useMemo(function () {
        const recommendedIds = new Set(recommendedSlots.map(function (slot) { return slot.id; }));
        const recommendedAgenda = agenda.filter(function (slot) { return recommendedIds.has(slot.id); });
        return findNextAvailableDay(recommendedAgenda, recommendedSlots, selectedDate);
    }, [agenda, recommendedSlots, selectedDate]);

    const currentFacultyGroup = useMemo(function () {
        return groupedByFaculty.find(function (group) {
            return group.faculty.id === selectedFacultyId;
        }) || groupedByFaculty[0] || null;
    }, [groupedByFaculty, selectedFacultyId]);

    const currentDeptGroup = useMemo(function () {
        return groupedByDept.find(function (group) {
            return group.department === selectedDept;
        }) || groupedByDept[0] || null;
    }, [groupedByDept, selectedDept]);

    const isFiltered = Boolean(scope !== 'all' || sortBy !== 'date' || facultyFilter || timeFilter || fromDate || toDate);

    function handleClearFilters() {
        setScope('all');
        setSortBy('date');
        setFacultyFilter('');
        setTimeFilter('');
        setFromDate('');
        setToDate('');
        setValidFromDate('');
        setValidToDate('');
    }

    const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);
    function updateDateRange(nextFrom, nextTo) {
        if (!nextFrom || !nextTo || nextFrom <= nextTo) {
            setValidFromDate(nextFrom);
            setValidToDate(nextTo);
        }
    }

    function ensureScopeAllowsWeek(targetDays) {
        if (!weekOverlapsScope(targetDays, agendaFilters)) {
            setScope('all');
            setFromDate('');
            setToDate('');
            const resetFilters = Object.assign({}, agendaFilters, {
                scope: 'all',
                fromDate: '',
                toDate: '',
            });
            return countSlotsByDate(filterAgendaSlots(openSlots, resetFilters));
        }
        return slotsByDate;
    }

    function handleWeekNav(delta) {
        const nextStart = addDays(weekStart, delta * 7);
        const newDays = buildWeekDays(nextStart);
        const effectiveSlotsByDate = ensureScopeAllowsWeek(newDays);
        onWeekStartChange(nextStart);
        const firstAvailable = newDays.find(function (day) { return (effectiveSlotsByDate.get(day) || 0) > 0; });
        onSelectDate(firstAvailable || newDays[0]);
    }

    function handleJumpThisWeek() {
        const thisDays = buildWeekDays(startThisWeek);
        const effectiveSlotsByDate = ensureScopeAllowsWeek(thisDays);
        onWeekStartChange(startThisWeek);
        const firstAvailable = thisDays.find(function (day) {
            return (effectiveSlotsByDate.get(day) || 0) > 0 && day >= today;
        });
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
        if (target.resetsFilters) {
            handleClearFilters();
        }
        onSelectDate(target.date);
        if (!weekDays.includes(target.date)) {
            onWeekStartChange(weekStartOf(target.date));
        }
    }

    return (
        <div className="agenda-container">
            <AgendaFilterBar
                scope={scope}
                onScopeChange={function (nextScope) {
                    setScope(nextScope);
                    if (nextScope !== 'custom') {
                        setFromDate('');
                        setToDate('');
                        setValidFromDate('');
                        setValidToDate('');
                    }
                    if (nextScope === 'this-week' && weekStart !== startThisWeek) {
                        const thisDays = buildWeekDays(startThisWeek);
                        onWeekStartChange(startThisWeek);
                        const firstOpen = openSlots.find(function (s) {
                            return s.date >= startThisWeek && s.date <= endThisWeek;
                        });
                        onSelectDate(firstOpen ? firstOpen.date : (thisDays.includes(today) ? today : startThisWeek));
                    } else if (nextScope === 'next-week' && weekStart !== startNextWeek) {
                        onWeekStartChange(startNextWeek);
                        const firstOpen = openSlots.find(function (s) {
                            return s.date >= startNextWeek && s.date <= endNextWeek;
                        });
                        onSelectDate(firstOpen ? firstOpen.date : startNextWeek);
                    }
                }}
                openCount={openSlots.length}
                countThisWeek={countThisWeek}
                countNextWeek={countNextWeek}
                sortBy={sortBy}
                onSortChange={setSortBy}
                facultyFilter={facultyFilter}
                onFacultyFilterChange={setFacultyFilter}
                facultyOptions={facultyOptions}
                showFacultyFilter={facultyOptions.length > 1}
                timeFilter={timeFilter}
                onTimeFilterChange={setTimeFilter}
                fromDate={fromDate}
                onFromDateChange={function (val) { setFromDate(val); setScope('custom'); updateDateRange(val, toDate); }}
                toDate={toDate}
                onToDateChange={function (val) { setToDate(val); setScope('custom'); updateDateRange(fromDate, val); }}
                invalidRange={invalidRange}
                isFiltered={isFiltered}
                onClearFilters={handleClearFilters}
            />

            <div className="agenda-view-mode-bar">
                {displayMode === 'day' && sortBy === 'date' ? (
                    <div className="week-nav" style={{ gap: 6 }}>
                        <button type="button" aria-label="Previous week" onClick={function () { handleWeekNav(-1); }}>‹</button>
                        <button type="button" onClick={handleJumpThisWeek}>This week</button>
                        <button type="button" aria-label="Next week" onClick={function () { handleWeekNav(1); }}>›</button>
                        <span className="muted small" style={{ marginLeft: 8, fontWeight: 600 }}>
                            {fmtShort(weekStart)} – {fmtShort(addDays(weekStart, 6))}
                        </span>
                    </div>
                ) : (
                    <span className="muted small" style={{ fontWeight: 600 }}>
                        Showing {agenda.length} available {agenda.length === 1 ? 'time' : 'times'}
                    </span>
                )}

                <div className="toggle sm auto" role="group" aria-label="Display style">
                    <button
                        type="button"
                        aria-pressed={displayMode === 'day'}
                        onClick={function () { setDisplayMode('day'); }}
                        title="Single day view (zero scrolling)"
                    >
                        Day by day
                    </button>
                    <button
                        type="button"
                        aria-pressed={displayMode === 'all'}
                        onClick={function () { setDisplayMode('all'); }}
                        title="View all days in list"
                    >
                        All days
                    </button>
                </div>
            </div>

            {classDays.length > 0 && (
                <section className="agenda-class-list" aria-label="Enrolled classes this week">
                    <h3>Enrolled classes this week</h3>
                    <div className="agenda-class-days">
                        {classDays.map(function (date) {
                            return (
                                <div className="agenda-class-day" key={date}>
                                    <h4>{fmtShort(date)}</h4>
                                    {classMeetingsByDay.get(date).map(function ({ key, section, meeting }) {
                                        return <CalendarClass key={key} section={section} meeting={meeting} />;
                                    })}
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            {displayMode === 'day' ? (
                <AgendaDayView
                    sortBy={sortBy}
                    weekDays={weekDays}
                    today={today}
                    selectedDate={selectedDate}
                    slotsByDate={slotsByDate}
                    activeDaySlots={activeDaySlots}
                    activeDayFaculty={activeDayFaculty}
                    nextAvailableDay={nextAvailableDay}
                    groupedByFaculty={groupedByFaculty}
                    currentFacultyGroup={currentFacultyGroup}
                    onSelectFaculty={setSelectedFacultyId}
                    groupedByDept={groupedByDept}
                    currentDeptGroup={currentDeptGroup}
                    onSelectDept={setSelectedDept}
                    pickedSlotId={pickedSlotId}
                    onSelectDate={onSelectDate}
                    onStepDay={handleStepDay}
                    onJumpToDay={handleJumpToDay}
                    onPick={onPick}
                />
            ) : (
                <AgendaAllDaysView
                    sortBy={sortBy}
                    today={today}
                    groupedByDate={groupedByDate}
                    groupedByFaculty={groupedByFaculty}
                    groupedByDept={groupedByDept}
                    pickedSlotId={pickedSlotId}
                    onPick={onPick}
                />
            )}

            {!agenda.length && (
                <div className="card empty" style={{ marginTop: 16 }}>
                    <h3>No available times match your filters</h3>
                    <p className="muted">
                        {openSlots.length
                            ? 'Try adjusting your date scope, faculty, or time of day filter.'
                            : 'No available times for the current faculty search.'}
                    </p>
                    {isFiltered && (
                        <div className="btn-row" style={{ justifyContent: 'center' }}>
                            <button type="button" className="btn sm" onClick={handleClearFilters}>
                                Clear all filters
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
