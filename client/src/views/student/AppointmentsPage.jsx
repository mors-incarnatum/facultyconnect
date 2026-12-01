import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useClockState } from '../../hooks/useApp.js';
import { useStudentRecords } from '../../hooks/useAppointments.js';
import AppointmentDialog from '../../components/AppointmentDialog.jsx';
import PageHead from '../../components/PageHead.jsx';
import { isCurrentAppointment, STATUSES } from '../../utils/presentation.js';
import { cap } from '../../utils/format.js';
import StatusState from '../../components/StatusState.jsx';
import AppointmentDetailCard from './components/AppointmentDetailCard.jsx';
import AppointmentListItem from './components/AppointmentListItem.jsx';
import { countByStatus } from '../shared/statusCounts.js';
import { isSafeRecordId } from '../../utils/validation.js';

function appointmentStamp(a) {
    return a && a.slot && a.slot.date && a.slot.start ? a.slot.date + a.slot.start : '';
}

function buildOrderedPool(records, now) {
    const current = [];
    const previous = [];
    for (const a of records) {
        if (a.slot && isCurrentAppointment(a, a.slot, now)) {
            current.push(a);
        } else {
            previous.push(a);
        }
    }
    current.sort(function (a, b) {
        return appointmentStamp(a).localeCompare(appointmentStamp(b));
    });
    previous.sort(function (a, b) {
        return appointmentStamp(b).localeCompare(appointmentStamp(a));
    });
    return current.concat(previous);
}

export default function AppointmentsPage() {
    const detailHeading = useRef(null);
    const listHeading = useRef(null);
    const returnPosition = useRef(0);
    const { now } = useClockState();
    const mine = useStudentRecords();
    const [params, setParams] = useSearchParams();
    const [dialog, setDialog] = useState(null);
    const rawStatus = params.get('status') || '';
    const status = STATUSES.includes(rawStatus) ? rawStatus : '';
    const rawId = params.get('id') || '';
    const invalidStatus = Boolean(rawStatus && !STATUSES.includes(rawStatus));
    const invalidId = Boolean(rawId && !isSafeRecordId(rawId));

    const pool = buildOrderedPool(mine, now);
    const statusCounts = countByStatus(pool);
    const list = status
        ? pool.filter(function (a) { return a.status === status; })
        : pool;
    const sel = list.find(function (a) {
        return !invalidId && a.id === rawId;
    }) || list[0] || null;

    function handleFilter(key, value) {
        const next = new URLSearchParams(params);
        next.delete('id');
        if (value) {
            next.set(key, value);
        } else {
            next.delete(key);
        }
        setParams(next);
    }

    function handleClearInvalidFilter() {
        if (invalidStatus) {
            setParams({});
            return;
        }
        const next = new URLSearchParams(params);
        next.delete('id');
        if (status) next.set('status', status);
        else next.delete('status');
        setParams(next);
    }

    function handleSelect(id) {
        const next = new URLSearchParams(params);
        next.set('id', id);
        returnPosition.current = window.scrollY;
        setParams(next);
        if (window.matchMedia('(max-width: 1100px)').matches) {
            requestAnimationFrame(function () {
                if (detailHeading.current) {
                    detailHeading.current.focus();
                    detailHeading.current.scrollIntoView({ block: 'start' });
                }
            });
        }
    }

    function handleBackToList() {
        if (listHeading.current) {
            listHeading.current.focus({ preventScroll: true });
        }
        window.scrollTo(0, returnPosition.current);
    }

    function handleDialogSaved(mode) {
        setDialog(null);
        if (mode === 'cancel' && status && sel) {
            const next = new URLSearchParams(params);
            next.delete('status');
            next.set('id', sel.id);
            setParams(next);
        }
    }

    return (
        <>
            <PageHead title="My appointments" subtitle="Review your current consultations and previous appointment records." />
            {(invalidStatus || invalidId) && (
                <div className="form-error" role="alert">
                    {invalidStatus ? 'This status filter is invalid.' : 'This appointment link is invalid.'}{' '}
                    <button className="btn" type="button" onClick={handleClearInvalidFilter}>
                        Clear filter
                    </button>
                </div>
            )}
            <div className="filters" role="group" aria-label="Appointment status" ref={listHeading} tabIndex={-1}>
                <button
                    type="button"
                    aria-pressed={!status}
                    onClick={function () { handleFilter('status', ''); }}
                >
                    All statuses ({pool.length})
                </button>
                {STATUSES.map(function (category) {
                    return (
                        <button
                            key={category}
                            type="button"
                            aria-pressed={status === category}
                            onClick={function () { handleFilter('status', category); }}
                        >
                            {cap(category)} ({statusCounts[category]})
                        </button>
                    );
                })}
            </div>
            <div className="two-col appointments-workspace">
                <div>
                    {list.length === 0 && (
                        <StatusState
                            tone="empty"
                            icon="calendar"
                            title="No appointments here"
                            description={
                                <>
                                    Try a different filter, or <Link to="/student/faculty">find a faculty member</Link>.
                                </>
                            }
                        />
                    )}
                    {list.map(function (a) {
                        return (
                            <AppointmentListItem
                                key={a.id}
                                appointment={a}
                                selected={Boolean(sel && sel.id === a.id)}
                                onSelect={handleSelect}
                            />
                        );
                    })}
                </div>
                {sel && (
                    <AppointmentDetailCard
                        appointment={sel}
                        now={now}
                        detailHeadingRef={detailHeading}
                        onBackToList={handleBackToList}
                        onEditTopic={function () { setDialog('edit'); }}
                        onCancelAppointment={function () { setDialog('cancel'); }}
                    />
                )}
            </div>
            {dialog && sel && (
                <AppointmentDialog
                    key={`${sel.id}:${dialog}`}
                    appointment={sel}
                    mode={dialog}
                    onClose={function () { setDialog(null); }}
                    onSaved={handleDialogSaved}
                />
            )}
        </>
    );
}
