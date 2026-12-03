import { fmtLong } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import AgendaFacultyCard from './AgendaFacultyCard.jsx';

export default function AgendaAllDaysView({
    sortBy,
    today,
    groupedByDate,
    groupedByFaculty,
    groupedByDept,
    pickedSlotId,
    onPick,
}) {
    return (
        <div className="agenda-all-days-scroll">
            {sortBy === 'date' && groupedByDate.map(function (group) {
                const isToday = group.date === today;
                return (
                    <section className="agenda-day-group" key={group.date} aria-label={fmtLong(group.date)}>
                        <div className="agenda-day-header">
                            <div className="agenda-day-title-row">
                                <h3 className="agenda-day-title">{fmtLong(group.date)}, {group.date.split('-')[0]}</h3>
                                {isToday && <span className="agenda-today-tag">Today</span>}
                            </div>
                            <span className="agenda-day-count">
                                {group.count} {group.count === 1
                                    ? 'time'
                                    : 'times'} available
                            </span>
                        </div>

                        <div className="agenda-faculty-list">
                            {group.facultyList.map(function (fItem) {
                                const primaryLocation = formatSlotLocation(fItem.slots[0]);
                                const subtitle = (
                                    <>
                                        <span>{fItem.faculty.rank
                                            ? `${fItem.faculty.rank} · `
                                            : ''}{fItem.faculty.department}</span>
                                        {primaryLocation && <span> · {primaryLocation}</span>}
                                    </>
                                );
                                return (
                                    <AgendaFacultyCard
                                        key={fItem.faculty.id}
                                        variant="day"
                                        faculty={fItem.faculty}
                                        subtitle={subtitle}
                                        slots={fItem.slots}
                                        pillsLabel="Available consultation slots:"
                                        pickedSlotId={pickedSlotId}
                                        onPick={onPick}
                                    />
                                );
                            })}
                        </div>
                    </section>
                );
            })}

            {sortBy === 'faculty' && groupedByFaculty.map(function (fGroup) {
                const subtitle = `${fGroup.faculty.rank
                    ? `${fGroup.faculty.rank} · `
                    : ''}${fGroup.faculty.department} · ${fGroup.count} available ${fGroup.count === 1
                    ? 'time'
                    : 'times'}`;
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

            {sortBy === 'department' && groupedByDept.map(function ({ department, facultyList, totalDeptSlots }) {
                return (
                    <section className="agenda-dept-section" key={department}>
                        <div className="agenda-dept-header">
                            {department} ·{' '}
                            <span className="muted small" style={{ fontWeight: 500 }}>
                                {totalDeptSlots} available {totalDeptSlots === 1
                                    ? 'time'
                                    : 'times'}
                            </span>
                        </div>

                        {facultyList.map(function (fGroup) {
                            const subtitle = `${fGroup.faculty.rank || 'Faculty'} · ${fGroup.count} available ${fGroup.count === 1
                                ? 'time'
                                : 'times'}`;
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
                    </section>
                );
            })}
        </div>
    );
}
