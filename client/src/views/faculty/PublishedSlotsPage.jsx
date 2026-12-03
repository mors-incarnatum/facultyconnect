import { Link, useSearchParams } from 'react-router-dom';
import { useAppointmentData } from '../../hooks/useApp.js';
import { useAuthState, useClockState } from '../../hooks/useApp.js';
import Field from '../../components/Field.jsx';
import PageHead from '../../components/PageHead.jsx';
import StatusState from '../../components/StatusState.jsx';
import PublishedSlotDay from '../../components/PublishedSlotDay.jsx';
import AvailabilityTabs from '../../components/AvailabilityTabs.jsx';
import { addDays, cap, fmtShort } from '../../utils/format.js';
import { buildPublishedSlotsViewModel, SLOT_STATUS_OPTIONS } from './publishedSlotsViewModel.js';

function weekLabel(start) {
    const endIso = addDays(start, 6);
    return `${fmtShort(start)} – ${fmtShort(endIso)}, ${endIso.slice(0, 4)}`;
}

function PublishedSlotsPage() {
    const { now } = useClockState();
    const { user } = useAuthState();
    const { slots, holderOf, appointments } = useAppointmentData();
    const [params, setParams] = useSearchParams();
    const model = buildPublishedSlotsViewModel({
        slots,
        appointments,
        holderOf,
        now,
        facultyId: user.id,
        rawFilterDate: params.get('date') || '',
        rawStatus: params.get('status') || '',
        rawWeek: params.get('week') || '',
    });
    const { filterDate, filterStatus, queryError, referencedSlotIds, list, weeks, openCount,
        activeWeek, weekIndex, days, hasFilters } = model;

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
                        title={hasFilters
                            ? 'No matching slots'
                            : 'No published slots'}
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
                            Week {weekIndex + 1} of {weeks.length} with matching slots · {openCount} open {openCount === 1
                                ? 'slot'
                                : 'slots'}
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
