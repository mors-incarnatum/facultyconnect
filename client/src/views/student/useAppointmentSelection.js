import { useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isCurrentAppointment, STATUSES } from '../../utils/presentation.js';
import { isSafeRecordId } from '../../utils/validation.js';
import { countByStatus } from '../shared/statusCounts.js';

function appointmentStamp(appointment) {
    return appointment && appointment.slot && appointment.slot.date && appointment.slot.start
        ? appointment.slot.date + appointment.slot.start
        : '';
}

function buildOrderedPool(records, now) {
    const current = [];
    const previous = [];
    for (const appointment of records) {
        if (appointment.slot && isCurrentAppointment(appointment, appointment.slot, now)) {
            current.push(appointment);
        } else {
            previous.push(appointment);
        }
    }
    current.sort(function (a, b) { return appointmentStamp(a).localeCompare(appointmentStamp(b)); });
    previous.sort(function (a, b) { return appointmentStamp(b).localeCompare(appointmentStamp(a)); });
    return current.concat(previous);
}

function resolveStatusFilter(rawStatus) {
    return {
        status: STATUSES.includes(rawStatus) ? rawStatus : '',
        invalidStatus: Boolean(rawStatus && !STATUSES.includes(rawStatus)),
    };
}

function selectAppointment(list, rawId, invalidId) {
    return list.find(function (appointment) {
        return !invalidId && appointment.id === rawId;
    }) || list[0] || null;
}

function shouldRestoreCancelledSelection(mode, status, selected) {
    return mode === 'cancel' && Boolean(status) && Boolean(selected);
}

export default function useAppointmentSelection({ records, now, listHeadingRef, detailHeadingRef }) {
    const [params, setParams] = useSearchParams();
    const returnPosition = useRef(0);
    const rawStatus = params.get('status') || '';
    const statusFilter = resolveStatusFilter(rawStatus);
    const status = statusFilter.status;
    const rawId = params.get('id') || '';
    const invalidStatus = statusFilter.invalidStatus;
    const invalidId = Boolean(rawId && !isSafeRecordId(rawId));
    const pool = buildOrderedPool(records, now);
    const statusCounts = countByStatus(pool);
    const list = status
        ? pool.filter(function (appointment) { return appointment.status === status; })
        : pool;
    const selected = selectAppointment(list, rawId, invalidId);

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
        if (status) {
            next.set('status', status);
        } else {
            next.delete('status');
        }
        setParams(next);
    }

    function handleSelect(id) {
        const next = new URLSearchParams(params);
        next.set('id', id);
        returnPosition.current = window.scrollY;
        setParams(next);
        if (window.matchMedia('(max-width: 1100px)').matches) {
            requestAnimationFrame(function () {
                if (detailHeadingRef.current) {
                    detailHeadingRef.current.focus();
                    detailHeadingRef.current.scrollIntoView({ block: 'start' });
                }
            });
        }
    }

    function handleBackToList() {
        if (listHeadingRef.current) {
            listHeadingRef.current.focus({ preventScroll: true });
        }
        window.scrollTo(0, returnPosition.current);
    }

    function handleDialogSaved(mode) {
        if (shouldRestoreCancelledSelection(mode, status, selected)) {
            const next = new URLSearchParams(params);
            next.delete('status');
            next.set('id', selected.id);
            setParams(next);
        }
    }

    return {
        status: status,
        invalidStatus: invalidStatus,
        invalidId: invalidId,
        pool: pool,
        statusCounts: statusCounts,
        list: list,
        selected: selected,
        handleFilter: handleFilter,
        handleClearInvalidFilter: handleClearInvalidFilter,
        handleSelect: handleSelect,
        handleBackToList: handleBackToList,
        handleDialogSaved: handleDialogSaved,
    };
}
