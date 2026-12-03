import { Link, useSearchParams } from 'react-router-dom';
import { hasEnded, isFutureSlot } from '../../utils/clock.js';
import { isRequestOpen } from '../../utils/presentation.js';
import { useAppointmentData } from '../../hooks/useApp.js';
import { useAuthState, useClockState } from '../../hooks/useApp.js';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import StatusState from '../../components/StatusState.jsx';
import PublishedSlotDay from '../../components/PublishedSlotDay.jsx';
import AvailabilityTabs from '../../components/AvailabilityTabs.jsx';
import { addDays, cap, fmtShort, weekStartOf } from '../../utils/format.js';
import { isCalendarDate } from '../../utils/validation.js';

const SLOT_STATUS_OPTIONS = ['available', 'pending', 'confirmed', 'closed'];

function weekLabel(start) {
    const endIso = addDays(start, 6);
    return `${fmtShort(start)} – ${fmtShort(endIso)}, ${endIso.slice(0, 4)}`;
}

function groupSlotsByDate(list, activeWeek) {
    const days = new Map();
    if (!activeWeek) {
        return days;
    }
    list.filter(function ({ slot }) {
        return weekStartOf(slot.date) === activeWeek;
    }).forEach(function (entry) {
        const entries = days.get(entry.slot.date) || [];
        entries.push(entry);
        days.set(entry.slot.date, entries);
    });
    return days;
}

function PublishedSlotsPage() {
    const { now } = useClockState();
    const { user } = useAuthState();
    const { slots, holderOf, appointments } = useAppointmentData();
    const [params, setParams] = useSearchParams();
    const rawFilterDate = params.get('date') || '';
    const filterDate = isCalendarDate(rawFilterDate) ? rawFilterDate : '';
    const rawStatus = params.get('status') || '';
    const filterStatus = SLOT_STATUS_OPTIONS.includes(rawStatus) ? rawStatus : '';
    const rawWeek = params.get('week') || '';
    const selectedWeek = isCalendarDate(rawWeek) && weekStartOf(rawWeek) === rawWeek ? rawWeek : '';
    const queryError = (rawFilterDate && !isCalendarDate(rawFilterDate))
        ? 'The date filter is invalid.'
        : (rawStatus && !SLOT_STATUS_OPTIONS.includes(rawStatus))
            ? 'The status filter is invalid.'
            : (rawWeek && !selectedWeek ? 'The selected week is invalid.' : '');

    const referencedSlotIds = new Set(appointments.map(function (appointment) {
        return appointment.slotId;
    }));

    const list = slots
        .filter(function (slot) {
            return slot.facultyId === user.id && !hasEnded(slot, now);
        })
        .map(function (slot) {
            return { slot: slot, holder: holderOf(slot.id), requestOpen: isRequestOpen(slot, now) };
        })
        .filter(function ({ slot, holder, requestOpen }) {
            const slotStatus = (holder && holder.status) || (requestOpen ? 'available' : 'closed');
            const visible = Boolean(holder) || isFutureSlot(slot, now);
            const matchesDate = !filterDate || slot.date === filterDate;
            const matchesStatus = !filterStatus || slotStatus === filterStatus;
            return visible && matchesDate && matchesStatus;
        })
        .sort(function (a, b) {
            return (a.slot.date + a.slot.start).localeCompare(b.slot.date + b.slot.start);
        });

    const weeks = Array.from(new Set(list.map(function ({ slot }) {
        return weekStartOf(slot.date);
    })));
    const openCount = list.filter(function (entry) { return entry.requestOpen && !entry.holder; }).length;
    const activeWeek = weeks.includes(selectedWeek) ? selectedWeek : (weeks[0] || '');
    const weekIndex = activeWeek ? weeks.indexOf(activeWeek) : -1;
    const days = groupSlotsByDate(list, activeWeek);
    const hasFilters = Boolean(filterDate || filterStatus);

    function handleFilterChange(event) {
        const { name, value } = event.target;
        const next = new URLSearchParams(params);
        if (value) {
            next.set(name, value);
        } else {
            next.delete(name);
        }
        next.delete('week');
        setParams(next);
    }

    function handleSelectWeek(week) {
        const next = new URLSearchParams(params);
        if (week) {
            next.set('week', week);
        } else {
            next.delete('week');
        }
        setParams(next);
    }

    function handleClearFilters() {
        setParams({});
    }

    return (
        <>
            <PageHead
                title="My consultation availability"
                subtitle="Create, review, edit, or remove the dates and times students can request."
            />
            {queryError && (
                <div className="form-error" role="alert">
                    {queryError} <button className="btn" type="button" onClick={handleClearFilters}>Clear filters</button>
                </div>
            )}
            <AvailabilityTabs>
                <Link className="btn primary" to="/faculty/availability/new">+ Add availability</Link>
            </AvailabilityTabs>
            <div className="filters published-slot-filters">
                <Field
                    name="date"
                    label="Filter slots by date"
                    type="date"
                    value={filterDate}
                    onChange={handleFilterChange}
                />
                <Field
                    name="status"
                    label="Filter slot status"
                    as="select"
                    value={filterStatus}
                    onChange={handleFilterChange}
                >
                    <option value="">All statuses</option>
                    {SLOT_STATUS_OPTIONS.map(function (status) {
                        return <option key={status} value={status}>{cap(status)}</option>;
                    })}
                </Field>
                <button
                    type="button"
                    className="btn clear-filters-btn"
                    disabled={!hasFilters}
                    onClick={handleClearFilters}
                >
                    Clear filters
                </button>
            </div>
            <section className="card published-slots">
                <h2>Published time slots</h2>
                <p className="muted faculty-spaced">
                    Browse by week and expand a day to manage your availability. Each time slot allows one consultation.
                </p>
                {!list.length && (
                    <StatusState
                        layout="inline"
                        tone="empty"
                        icon="clock"
                        title={hasFilters ? 'No matching slots' : 'No published slots'}
                        description={
                            hasFilters
                                ? 'Try another date or status, or clear the filters.'
                                : 'Add a time or publish weekly hours to get started.'
                        }
                    />
                )}
                {weeks.length > 0 && (
                    <>
                        <div className="published-week-navigation" role="group" aria-label="Published slot weeks">
                            <button
                                type="button"
                                className="btn"
                                disabled={weekIndex <= 0}
                                onClick={function () { handleSelectWeek(weeks[weekIndex - 1]); }}
                            >
                                ← Previous week
                            </button>
                            <Field
                                name="publishedWeek"
                                label="Published week"
                                as="select"
                                value={activeWeek}
                                onChange={function (event) { handleSelectWeek(event.target.value); }}
                            >
                                {weeks.map(function (week) {
                                    return <option key={week} value={week}>{weekLabel(week)}</option>;
                                })}
                            </Field>
                            <button
                                type="button"
                                className="btn"
                                disabled={weekIndex >= weeks.length - 1}
                                onClick={function () { handleSelectWeek(weeks[weekIndex + 1]); }}
                            >
                                Next week →
                            </button>
                        </div>
                        <p className="muted small" role="status">
                            Week {weekIndex + 1} of {weeks.length} with matching slots · {openCount} open {openCount === 1 ? 'slot' : 'slots'}
                        </p>
                        <div className="published-days" key={activeWeek}>
                            {Array.from(days).map(function ([date, entries]) {
                                return (
                                    <PublishedSlotDay
                                        key={date}
                                        date={date}
                                        entries={entries}
                                        referencedSlotIds={referencedSlotIds}
                                    />
                                );
                            })}
                        </div>
                    </>
                )}
            </section>
        </>
    );
}

export default PublishedSlotsPage;
