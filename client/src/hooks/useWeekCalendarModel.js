import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, parseDate, weekStartOf } from '../utils/format.js';
import { useAppointmentData, useClockState, useFacultyDirectory, useStudentWorkspace } from './useApp.js';
import {
    buildClassMeetingsByDay,
    buildWeekGridCells,
    countOpenByPeriod,
    findNextOpenSlot,
    getOpenSlots,
    getPeriodTimes,
} from '../utils/calendarAgenda.js';
import { ACTIVE } from '../utils/presentation.js';
import { getSectionMeetings, weekdayOfIso } from '../utils/enrollment.js';

function buildDays(startIso, count) {
    return Array.from({ length: count }, function (_, index) { return addDays(startIso, index); });
}

export default function useWeekCalendarModel({ facultyIds, bookableFacultyIds, studentId, enrolledSections, pickedSlotId, onPick }) {
    const { today } = useClockState();
    const { slots, appointments, getSlot } = useAppointmentData();
    const { getFaculty } = useFacultyDirectory();
    const { isAvailable, findClassConflict, isRecommendedSlot } = useStudentWorkspace();
    const slotFacultyIds = bookableFacultyIds || facultyIds;
    const [weekStart, setWeekStart] = useState(function () { return weekStartOf(today); });
    const [view, setView] = useState(function () {
        if (window.matchMedia('(max-width: 700px)').matches) {
            return 'agenda';
        }
        return 'calendar';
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
    let pickedSlot = null;
    if (pickedSlotId) {
        pickedSlot = getSlot(pickedSlotId);
    }

    function syncToSlot(slot) {
        if (!slot?.date) return;
        setWeekStart(weekStartOf(slot.date));
        setSelectedDate(slot.date);
        if (slot.start < '12:00') {
            setPeriod('morning');
        } else {
            setPeriod('afternoon');
        }
        const weekday = parseDate(slot.date).getUTCDay();
        if (weekday === 0 || weekday === 6) setIncludeWeekend(true);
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
        let dayCount = 5;
        if (includeWeekend) {
            dayCount = 7;
        }
        return buildDays(weekStart, dayCount);
    }, [weekStart, includeWeekend]);
    const classMeetingsByDay = useMemo(function () {
        return buildClassMeetingsByDay(enrolledSections, buildDays(weekStart, 7), getSectionMeetings, weekdayOfIso);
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
        return buildWeekGridCells({ slots: visibleSlots, appointments, facultyIds, days, studentId, isAvailable });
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
            let nextSelectedDate = nextStart;
            if (weekOpenSlot) {
                nextSelectedDate = weekOpenSlot.date;
            } else if (today >= nextStart && today <= nextEnd) {
                nextSelectedDate = today;
            }
            setSelectedDate(nextSelectedDate);
        }
    }

    function handleJumpNext() {
        const next = findNextOpenSlot(recommendedSlots, today);
        if (!next) return;
        if (pickedSlotId === next.id) syncToSlot(next);
        onPick([next]);
    }

    return { today, slots, appointments, getSlot, getFaculty, isAvailable, findClassConflict,
        isRecommendedSlot, slotFacultyIds, weekStart, setWeekStart, view, setView, includeWeekend,
        setIncludeWeekend, period, setPeriod, selectedDate, setSelectedDate, openSlots,
        recommendedSlots, pickedSlot, syncToSlot, days, classMeetingsByDay, cells,
        periodCounts, times, stepWeek, handleJumpNext };
}
