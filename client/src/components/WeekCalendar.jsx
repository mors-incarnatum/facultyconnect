import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, parseDate, weekStartOf } from '../utils/format.js';
import {
    buildWeekGridCells,
    countOpenByPeriod,
    findNextOpenSlot,
    getOpenSlots,
    getPeriodTimes,
} from '../utils/calendarAgenda.js';
import { useAppointmentData, useClockState, useFacultyDirectory, useStudentWorkspace } from '../hooks/useApp.js';
import AgendaView from './calendar/AgendaView.jsx';
import WeekGridView from './calendar/WeekGridView.jsx';
import { ACTIVE } from '../utils/presentation.js';
import { getSectionMeetings, weekdayOfIso } from '../utils/enrollment.js';

function buildDays(startIso, count) {
    return Array.from({ length: count }, function (_, index) {
        return addDays(startIso, index);
    });
}

export default function WeekCalendar({ facultyIds, bookableFacultyIds, studentId, enrolledSections, onPick, pickedSlotId, title, viewActions, className = '' }) {
    const { today } = useClockState();
    const { slots, appointments, getSlot } = useAppointmentData();
    const { getFaculty } = useFacultyDirectory();
    const { isAvailable, findClassConflict, isRecommendedSlot } = useStudentWorkspace();
    const slotFacultyIds = bookableFacultyIds || facultyIds;
    const [weekStart, setWeekStart] = useState(function () { return weekStartOf(today); });
    const [view, setView] = useState(function () {
        return window.matchMedia('(max-width: 700px)').matches ? 'agenda' : 'calendar';
    });
    const [includeWeekend, setIncludeWeekend] = useState(false);
    const [period, setPeriod] = useState('morning');
    const [selectedDate, setSelectedDate] = useState(today);
    const initialized = useRef(false);

    const openSlots = useMemo(function () {
        return getOpenSlots(slots, slotFacultyIds, isAvailable, getFaculty);
    }, [slots, slotFacultyIds, isAvailable, getFaculty]);
    const recommendedSlots = useMemo(function () {
        return openSlots.filter(isRecommendedSlot);
    }, [openSlots, isRecommendedSlot]);

    const pickedSlot = pickedSlotId ? getSlot(pickedSlotId) : null;

    function syncToSlot(slot) {
        if (!slot?.date) {
            return;
        }
        setWeekStart(weekStartOf(slot.date));
        setSelectedDate(slot.date);
        setPeriod(slot.start < '12:00' ? 'morning' : 'afternoon');
        const weekday = parseDate(slot.date).getUTCDay();
        if (weekday === 0 || weekday === 6) {
            setIncludeWeekend(true);
        }
    }

    useEffect(function () {
        if (pickedSlot) {
            initialized.current = true;
            syncToSlot(pickedSlot);
            return;
        }
        if (!initialized.current && openSlots[0]) {
            initialized.current = true;
            syncToSlot(openSlots[0]);
        }
    }, [pickedSlotId, pickedSlot?.date, pickedSlot?.start, openSlots.length]);

    const days = useMemo(function () {
        return buildDays(weekStart, includeWeekend ? 7 : 5);
    }, [weekStart, includeWeekend]);

    const classMeetingsByDay = useMemo(function () {
        const byDate = new Map();
        if (!enrolledSections?.length) return byDate;

        const dates = buildDays(weekStart, 7);
        const byWeekday = new Map(dates.map(function (date) {
            const entries = [];
            byDate.set(date, entries);
            return [weekdayOfIso(date), entries];
        }));
        enrolledSections.forEach(function (section) {
            getSectionMeetings(section).forEach(function (meeting, index) {
                if (meeting?.start && meeting.end && meeting.start < meeting.end) {
                    byWeekday.get(meeting.day)?.push({ key: `${section.id}-${index}`, section, meeting });
                }
            });
        });
        byDate.forEach(function (entries) {
            entries.sort(function (a, b) { return a.meeting.start.localeCompare(b.meeting.start); });
        });
        return byDate;
    }, [enrolledSections, weekStart]);

    const visibleSlots = useMemo(function () {
        if (!bookableFacultyIds) return slots;
        const bookableSet = new Set(bookableFacultyIds);
        const ownActiveSlotIds = new Set((appointments || [])
            .filter(function (appointment) {
                return Boolean(studentId && appointment.studentId === studentId && ACTIVE.includes(appointment.status));
            })
            .map(function (appointment) { return appointment.slotId; }));
        return (slots || []).filter(function (slot) {
            return bookableSet.has(slot.facultyId) || ownActiveSlotIds.has(slot.id);
        });
    }, [slots, appointments, bookableFacultyIds, studentId]);

    const cells = useMemo(function () {
        return buildWeekGridCells(visibleSlots, appointments, facultyIds, days, studentId, isAvailable);
    }, [visibleSlots, appointments, facultyIds, days, studentId, isAvailable]);

    const periodCounts = useMemo(function () {
        return countOpenByPeriod(openSlots, days);
    }, [openSlots, days]);

    const times = useMemo(function () {
        return getPeriodTimes(visibleSlots, facultyIds, days, period);
    }, [visibleSlots, facultyIds, days, period]);

    function stepWeek(nextStart) {
        const nextEnd = addDays(nextStart, 6);
        setWeekStart(nextStart);
        if (selectedDate < nextStart || selectedDate > nextEnd) {
            const weekOpenSlot = openSlots.find(function (slot) {
                return slot.date >= nextStart && slot.date <= nextEnd;
            });
            if (weekOpenSlot) {
                setSelectedDate(weekOpenSlot.date);
            } else if (today >= nextStart && today <= nextEnd) {
                setSelectedDate(today);
            } else {
                setSelectedDate(nextStart);
            }
        }
    }

    function handleJumpNext() {
        const next = findNextOpenSlot(recommendedSlots, today);
        if (!next) {
            return;
        }
        if (pickedSlotId === next.id) {
            syncToSlot(next);
        }
        onPick([next]);
    }

    return (
        <div className={`card week ${className}`.trim()}>
            <div className="toolbar">
                <div className="calendar-view-controls">
                    {viewActions}
                    <div className="toggle" role="group" aria-label="Availability display">
                        {['calendar', 'agenda'].map(function (value) {
                            return (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={view === value}
                                    onClick={function () { setView(value); }}
                                >
                                    {value === 'agenda' ? 'Agenda' : 'Week grid'}
                                </button>
                            );
                        })}
                    </div>
                </div>
                <button type="button" className="btn sm" disabled={!recommendedSlots.length} onClick={handleJumpNext}>
                    Next available time
                </button>
            </div>

            {view === 'agenda' ? (
                <AgendaView
                    today={today}
                    weekStart={weekStart}
                    selectedDate={selectedDate}
                    openSlots={openSlots}
                    recommendedSlots={recommendedSlots}
                    facultyIds={facultyIds}
                    pickedSlotId={pickedSlotId}
                    getFaculty={getFaculty}
                    onWeekStartChange={setWeekStart}
                    onSelectDate={setSelectedDate}
                    onPick={onPick}
                    classMeetingsByDay={classMeetingsByDay}
                />
            ) : (
                <WeekGridView
                    title={title}
                    today={today}
                    weekStart={weekStart}
                    days={days}
                    times={times}
                    cells={cells}
                    period={period}
                    periodCounts={periodCounts}
                    openCount={openSlots.length}
                    includeWeekend={includeWeekend}
                    pickedSlotId={pickedSlotId}
                    getFaculty={getFaculty}
                    findClassConflict={findClassConflict}
                    classMeetingsByDay={classMeetingsByDay}
                    onPrevWeek={function () { stepWeek(addDays(weekStart, -7)); }}
                    onThisWeek={function () { stepWeek(weekStartOf(today)); }}
                    onNextWeek={function () { stepWeek(addDays(weekStart, 7)); }}
                    onPeriodChange={setPeriod}
                    onToggleWeekend={function () { setIncludeWeekend(function (prev) { return !prev; }); }}
                    onPick={onPick}
                />
            )}

            <div className="legend">
                <span><i aria-hidden="true" style={{ background: 'var(--green-100)' }} />Available</span>
                <span><i aria-hidden="true" style={{ background: 'var(--confirmed-bg, var(--grey-bg))', border: '1px solid var(--line)' }} />Confirmed</span>
                <span><i aria-hidden="true" style={{ background: 'var(--amber-bg)' }} />Reserved / pending</span>
                <span><i aria-hidden="true" style={{ background: 'var(--red-bg, #fdecea)', border: '1px dashed var(--red, #b42318)' }} />Class conflict</span>
                {Array.from(classMeetingsByDay.values()).some(function (meetings) { return meetings.length > 0; }) && (
                    <span><i aria-hidden="true" className="calendar-class-swatch" />Enrolled class</span>
                )}
            </div>
        </div>
    );
}
