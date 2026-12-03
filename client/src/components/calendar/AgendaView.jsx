import { fmtShort } from '../../utils/format.js';
import AgendaFilterBar from './AgendaFilterBar.jsx';
import useAgendaViewModel from './useAgendaViewModel.js';
import { AgendaModeBar, AgendaResults, EmptyAgendaState, EnrolledClassesSection } from './AgendaSections.jsx';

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
    const model = useAgendaViewModel({ today, weekStart, selectedDate, openSlots, recommendedSlots,
        facultyIds, getFaculty, onWeekStartChange, onSelectDate });
    const { displayMode, setDisplayMode, scope, sortBy, setSortBy, facultyFilter, setFacultyFilter,
        fromDate, toDate, handleFromDateChange, handleToDateChange, timeFilter, setTimeFilter,
        setSelectedFacultyId, setSelectedDept, weekDays, agenda, groups,
        countThisWeek, countNextWeek, facultyOptions, nextAvailableDay, currentFacultyGroup,
        currentDeptGroup, invalidRange, isFiltered, handleClearFilters,
        handleWeekNav, handleJumpThisWeek, handleStepDay, handleJumpToDay, handleScopeChange } = model;
    const classDays = weekDays.filter(function (date) { return classMeetingsByDay?.get(date)?.length; });
    const slotsByDate = groups.dateCounts;
    const groupedByDate = groups.byDate;
    const groupedByFaculty = groups.byFaculty;
    const groupedByDept = groups.byDepartment;
    const activeDaySlots = groups.selectedDaySlots;
    const activeDayFaculty = groups.selectedDayFaculty;

    return (
        <div className="agenda-container">
            <AgendaFilterBar
                scope={scope}
                onScopeChange={handleScopeChange}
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
                onFromDateChange={handleFromDateChange}
                toDate={toDate}
                onToDateChange={handleToDateChange}
                invalidRange={invalidRange}
                isFiltered={isFiltered}
                onClearFilters={handleClearFilters}
            />

            <AgendaModeBar displayMode={displayMode} onDisplayModeChange={setDisplayMode} sortBy={sortBy}
                agendaCount={agenda.length} weekStart={weekStart} onWeekNav={handleWeekNav}
                onJumpThisWeek={handleJumpThisWeek} />

            <EnrolledClassesSection classDays={classDays} classMeetingsByDay={classMeetingsByDay} formatDate={fmtShort} />

            <AgendaResults displayMode={displayMode}
                dayProps={{
                    sortBy,
                    weekDays, today, selectedDate, slotsByDate, activeDaySlots, activeDayFaculty,
                    nextAvailableDay, groupedByFaculty, currentFacultyGroup, onSelectFaculty: setSelectedFacultyId,
                    groupedByDept, currentDeptGroup, onSelectDept: setSelectedDept, pickedSlotId, onSelectDate,
                    onStepDay: handleStepDay, onJumpToDay: handleJumpToDay, onPick,
                }}
                allDaysProps={{ sortBy, today, groupedByDate, groupedByFaculty, groupedByDept, pickedSlotId, onPick }} />

            <EmptyAgendaState agendaLength={agenda.length} openLength={openSlots.length} isFiltered={isFiltered}
                onClearFilters={handleClearFilters} />
        </div>
    );
}
