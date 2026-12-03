import { hasEnded, isFutureSlot } from '../../utils/clock.js';
import { isRequestOpen } from '../../utils/presentation.js';
import { isCalendarDate } from '../../utils/validation.js';
import { weekStartOf } from '../../utils/format.js';

export const SLOT_STATUS_OPTIONS = ['available', 'pending', 'confirmed', 'closed'];

export function buildPublishedSlotsViewModel({
    slots,
    appointments,
    holderOf,
    now,
    facultyId,
    rawFilterDate,
    rawStatus,
    rawWeek,
}) {
    let filterDate = '';
    if (isCalendarDate(rawFilterDate)) {
        filterDate = rawFilterDate;
    }
    let filterStatus = '';
    if (SLOT_STATUS_OPTIONS.includes(rawStatus)) {
        filterStatus = rawStatus;
    }
    let selectedWeek = '';
    if (isCalendarDate(rawWeek) && weekStartOf(rawWeek) === rawWeek) {
        selectedWeek = rawWeek;
    }
    let queryError = '';
    if (rawFilterDate && !isCalendarDate(rawFilterDate)) queryError = 'The date filter is invalid.';
    else if (rawStatus && !SLOT_STATUS_OPTIONS.includes(rawStatus)) queryError = 'The status filter is invalid.';
    else if (rawWeek && !selectedWeek) queryError = 'The selected week is invalid.';

    const referencedSlotIds = new Set(appointments.map(function (appointment) { return appointment.slotId; }));
    const list = slots
        .filter(function (slot) { return slot.facultyId === facultyId && !hasEnded(slot, now); })
        .map(function (slot) {
            return { slot: slot, holder: holderOf(slot.id), requestOpen: isRequestOpen(slot, now) };
        })
        .filter(function ({ slot, holder, requestOpen }) {
            let fallbackStatus = 'closed';
            if (requestOpen) {
                fallbackStatus = 'available';
            }
            const slotStatus = (holder && holder.status) || fallbackStatus;
function matchesPublishedSlotFilters({ visible, slot, slotStatus, filterDate, filterStatus }) {
    if (!visible) {
        return false;
    }
    if (filterDate && slot.date !== filterDate) {
        return false;
    }
    if (filterStatus && slotStatus !== filterStatus) {
        return false;
    }
    return true;
}

            const visible = Boolean(holder) || isFutureSlot(slot, now);
            return matchesPublishedSlotFilters({ visible, slot, slotStatus, filterDate, filterStatus });
        })
        .sort(function (a, b) { return (a.slot.date + a.slot.start).localeCompare(b.slot.date + b.slot.start); });
    const weeks = Array.from(new Set(list.map(function ({ slot }) { return weekStartOf(slot.date); })));
    let activeWeek = weeks[0] || '';
    if (weeks.includes(selectedWeek)) {
        activeWeek = selectedWeek;
    }
    let weekIndex = -1;
    if (activeWeek) {
        weekIndex = weeks.indexOf(activeWeek);
    }
    const days = new Map();
    if (activeWeek) {
        list.filter(function ({ slot }) { return weekStartOf(slot.date) === activeWeek; }).forEach(function (entry) {
            const entries = days.get(entry.slot.date) || [];
            entries.push(entry);
            days.set(entry.slot.date, entries);
        });
    }
    return {
        filterDate,
        filterStatus,
        selectedWeek,
        queryError,
        referencedSlotIds,
        list,
        weeks,
        activeWeek,
        weekIndex,
        days,
        openCount: list.filter(function (entry) { return entry.requestOpen && !entry.holder; }).length,
        hasFilters: Boolean(filterDate || filterStatus),
    };
}
