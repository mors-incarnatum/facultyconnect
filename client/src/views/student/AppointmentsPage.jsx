import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClockState } from '../../hooks/useApp.js';
import { useStudentRecords } from '../../hooks/useAppointments.js';
import AppointmentDialog from '../../components/AppointmentDialog.jsx';
import PageHead from '../../components/PageHead.jsx';
import { STATUSES } from '../../utils/presentation.js';
import { cap } from '../../utils/format.js';
import StatusState from '../../components/StatusState.jsx';
import AppointmentDetailCard from './components/AppointmentDetailCard.jsx';
import AppointmentListItem from './components/AppointmentListItem.jsx';
import useAppointmentSelection from './useAppointmentSelection.js';

export default function AppointmentsPage() {
    const detailHeading = useRef(null);
    const listHeading = useRef(null);
    const { now } = useClockState();
    const mine = useStudentRecords();
    const [dialog, setDialog] = useState(null);
    const selection = useAppointmentSelection({
        records: mine,
        now: now,
        listHeadingRef: listHeading,
        detailHeadingRef: detailHeading,
    });
    const {
        status, invalidStatus, invalidId, pool, statusCounts, list, selected: sel,
        handleFilter, handleClearInvalidFilter, handleSelect, handleBackToList,
    } = selection;

    function handleDialogSaved(mode) {
        setDialog(null);
        selection.handleDialogSaved(mode);
    }

    let invalidFilterMessage = '';
    if (invalidStatus) {
        invalidFilterMessage = 'This status filter is invalid.';
    } else if (invalidId) {
        invalidFilterMessage = 'This appointment link is invalid.';
    }

    return (
        <>
            <PageHead title="My appointments" subtitle="Review your current consultations and previous appointment records." />
            {(invalidStatus || invalidId) && (
                <div className="form-error" role="alert">
                    {invalidFilterMessage}{' '}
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
