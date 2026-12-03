import { addDays, fmtLong, fmtShort, parseDate } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import { DOW_NAMES, shortFacultyName } from '../../utils/calendarAgenda.js';
import AgendaFacultyCard from './AgendaFacultyCard.jsx';

function pluralizeTime(count) {
    if (count === 1) {
        return 'time';
    }
    return 'times';
}

function formatRankPrefix(rank) {
    if (rank) {
        return `${rank} \u00b7 `;
    }
    return '';
}

function getDayTabClassName(isSelected, slotCount, isToday) {
    const classes = ['agenda-day-tab'];
    if (isSelected) {
        classes.push('selected');
    }
    if (slotCount === 0) {
        classes.push('empty');
    }
    if (isToday) {
        classes.push('today');
    }
    return classes.join(' ');
}

function formatSlotCountLabel(slotCount) {
    if (slotCount > 0) {
        return `${slotCount} open`;
    }
    return '\u2014';
}

function getEntityTabClassName(isSelected) {
    if (isSelected) {
        return 'agenda-entity-tab selected';
    }
    return 'agenda-entity-tab';
}

function formatDaySubtitle(faculty, primaryLocation) {
    const rankPrefix = formatRankPrefix(faculty?.rank);
    return (
        <>
            <span>{rankPrefix}{faculty?.department}</span>
            {primaryLocation && <span> · {primaryLocation}</span>}
        </>
    );
}

function DayDatePane({
    weekDays,
    today,
    selectedDate,
    slotsByDate,
    activeDaySlots,
    activeDayFaculty,
    nextAvailableDay,
    pickedSlotId,
    onSelectDate,
    onStepDay,
    onJumpToDay,
    onPick,
}) {
    return (
        <>
            <div className="agenda-day-strip" role="group" aria-label="Select day">
                {weekDays.map(function (day) {
                    const dateObj = parseDate(day);
                    const dow = DOW_NAMES[dateObj.getUTCDay()];
                    const num = dateObj.getUTCDate();
                    const slotCount = slotsByDate.get(day) || 0;
                    const isSelected = day === selectedDate;
                    const isToday = day === today;
                    const tabClassParts = ['agenda-day-tab'];
                    if (isSelected) {
                        tabClassParts.push('selected');
                    }
                    if (slotCount === 0) {
                        tabClassParts.push('empty');
                    }
                    if (isToday) {
                        tabClassParts.push('today');
                    }
                    let countText = '—';
                    if (slotCount > 0) {
                        countText = `${slotCount} open`;
                    }

                    return (
                        <button
                            key={day}
                            type="button"
                            className={tabClassParts.join(' ')}
                            onClick={function () { onSelectDate(day); }}
                            aria-pressed={isSelected}
                            title={`${fmtLong(day)} · ${slotCount} available`}
                        >
                            <span className="agenda-tab-dow">{dow}</span>
                            <span className="agenda-tab-num">{num}</span>
                            <span className="agenda-tab-count">
                                {countText}
                            </span>
                            {isToday && <span className="agenda-tab-today-dot" aria-hidden="true" title="Today" />}
                        </button>
                    );
                })}
            </div>

            <div className="agenda-day-stepper">
                <button
                    type="button"
                    className="agenda-stepper-btn"
                    onClick={function () { onStepDay(-1); }}
                    aria-label={`Previous day (${fmtShort(addDays(selectedDate, -1))})`}
                >
                    ‹ {fmtShort(addDays(selectedDate, -1))}
                </button>

                <div className="agenda-stepper-current">
                    <strong>{fmtLong(selectedDate)}, {selectedDate.split('-')[0]}</strong>
                    {selectedDate === today && <span className="agenda-today-tag">Today</span>}
                    <span className="muted small">({activeDaySlots.length} available)</span>
                </div>

                <button
                    type="button"
                    className="agenda-stepper-btn"
                    onClick={function () { onStepDay(1); }}
                    aria-label={`Next day (${fmtShort(addDays(selectedDate, 1))})`}
                >
                    {fmtShort(addDays(selectedDate, 1))} ›
                </button>
            </div>

            <DayAgendaContent
                activeDayFaculty={activeDayFaculty}
                selectedDate={selectedDate}
                nextAvailableDay={nextAvailableDay}
                pickedSlotId={pickedSlotId}
                onJumpToDay={onJumpToDay}
                onPick={onPick}
            />
        </>
    );
}

function DayAgendaContent({
    activeDayFaculty,
    selectedDate,
    nextAvailableDay,
    pickedSlotId,
    onJumpToDay,
    onPick,
}) {
    if (activeDayFaculty.length > 0) {
        return (
            <div className="agenda-faculty-list">
                {activeDayFaculty.map(function (fItem) {
                    const primaryLocation = formatSlotLocation(fItem.slots[0]);
                    return (
                        <AgendaFacultyCard
                            key={fItem.faculty.id}
                            variant="day"
                            faculty={fItem.faculty}
                            subtitle={formatDaySubtitle(fItem.faculty, primaryLocation)}
                            slots={fItem.slots}
                            pillsLabel="Available times:"
                            pickedSlotId={pickedSlotId}
                            onPick={onPick}
                        />
                    );
                })}
            </div>
        );
    }

    let resetSuffix = '';
    if (nextAvailableDay?.resetsFilters) {
        resetSuffix = ' · resets filters';
    }

    return (
        <div className="agenda-day-empty">
            <p className="muted">No consultation times available on {fmtLong(selectedDate)}.</p>
            {nextAvailableDay && (
                <button
                    type="button"
                    className="btn sm"
                    onClick={function () { onJumpToDay(nextAvailableDay); }}
                >
                    Jump to next available: {fmtShort(nextAvailableDay.date)} ({nextAvailableDay.count} open)
                    {resetSuffix} →
                </button>
            )}
        </div>
    );
}

function FacultyAgendaPane({
    groupedByFaculty,
    currentFacultyGroup,
    pickedSlotId,
    onSelectFaculty,
    onPick,
}) {
    const faculty = currentFacultyGroup.faculty;
    let rankPrefix = '';
    if (faculty.rank) {
        rankPrefix = `${faculty.rank} · `;
    }
    const subtitle = `${rankPrefix}${faculty.department} · ${currentFacultyGroup.count} available ${pluralizeTime(currentFacultyGroup.count)}`;

    return (
        <>
            <div className="agenda-entity-strip" role="group" aria-label="Select faculty">
                {groupedByFaculty.map(function (fg) {
                    const isSel = fg.faculty.id === faculty.id;
                    let tabClass = 'agenda-entity-tab';
                    if (isSel) {
                        tabClass = 'agenda-entity-tab selected';
                    }
                    return (
                        <button
                            key={fg.faculty.id}
                            type="button"
                            className={tabClass}
                            onClick={function () { onSelectFaculty(fg.faculty.id); }}
                            aria-pressed={isSel}
                        >
                            <span>{shortFacultyName(fg.faculty)}</span>
                            <span className="tab-badge">{fg.count}</span>
                        </button>
                    );
                })}
            </div>

            <AgendaFacultyCard
                variant="grouped"
                faculty={faculty}
                subtitle={subtitle}
                dates={currentFacultyGroup.dates}
                pickedSlotId={pickedSlotId}
                onPick={onPick}
            />
        </>
    );
}

function DepartmentAgendaPane({
    groupedByDept,
    currentDeptGroup,
    pickedSlotId,
    onSelectDept,
    onPick,
}) {
    return (
        <>
            <div className="agenda-entity-strip" role="group" aria-label="Select department">
                {groupedByDept.map(function (dg) {
                    const isSel = dg.department === currentDeptGroup.department;
                    let tabClass = 'agenda-entity-tab';
                    if (isSel) {
                        tabClass = 'agenda-entity-tab selected';
                    }
                    return (
                        <button
                            key={dg.department}
                            type="button"
                            className={tabClass}
                            onClick={function () { onSelectDept(dg.department); }}
                            aria-pressed={isSel}
                        >
                            <span>{dg.department}</span>
                            <span className="tab-badge">{dg.totalDeptSlots}</span>
                        </button>
                    );
                })}
            </div>

            <div className="agenda-dept-section">
                {currentDeptGroup.facultyList.map(function (fGroup) {
                    const subtitle = `${fGroup.faculty.rank || 'Faculty'} · ${fGroup.count} available ${pluralizeTime(fGroup.count)}`;
                    return (
                        <AgendaFacultyCard
                            key={fGroup.faculty.id}
                            variant="grouped"
                            faculty={fGroup.faculty}
                            subtitle={subtitle}
                            dates={fGroup.dates}
                            pickedSlotId={pickedSlotId}
                            onPick={onPick}
                        />
                    );
                })}
            </div>
        </>
    );
}

export default function AgendaDayView({
    sortBy,
    weekDays,
    today,
    selectedDate,
    slotsByDate,
    activeDaySlots,
    activeDayFaculty,
    nextAvailableDay,
    groupedByFaculty,
    currentFacultyGroup,
    onSelectFaculty,
    groupedByDept,
    currentDeptGroup,
    onSelectDept,
    pickedSlotId,
    onSelectDate,
    onStepDay,
    onJumpToDay,
    onPick,
}) {
    if (sortBy === 'date') {
        return (
            <DayDatePane
                weekDays={weekDays}
                today={today}
                selectedDate={selectedDate}
                slotsByDate={slotsByDate}
                activeDaySlots={activeDaySlots}
                activeDayFaculty={activeDayFaculty}
                nextAvailableDay={nextAvailableDay}
                pickedSlotId={pickedSlotId}
                onSelectDate={onSelectDate}
                onStepDay={onStepDay}
                onJumpToDay={onJumpToDay}
                onPick={onPick}
            />
        );
    }

    if (sortBy === 'faculty' && currentFacultyGroup) {
        return (
            <FacultyAgendaPane
                groupedByFaculty={groupedByFaculty}
                currentFacultyGroup={currentFacultyGroup}
                pickedSlotId={pickedSlotId}
                onSelectFaculty={onSelectFaculty}
                onPick={onPick}
            />
        );
    }

    if (sortBy === 'department' && currentDeptGroup) {
        return (
            <DepartmentAgendaPane
                groupedByDept={groupedByDept}
                currentDeptGroup={currentDeptGroup}
                pickedSlotId={pickedSlotId}
                onSelectDept={onSelectDept}
                onPick={onPick}
            />
        );
    }

    return null;
}
