import { useEffect } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import PageHead from '../../components/PageHead.jsx';
import AppointmentSummary from '../../components/AppointmentSummary.jsx';
import MissingRecord from '../../components/MissingRecord.jsx';
import { useFacultyWorkspace } from '../../hooks/useApp.js';
import { useAppointment } from '../../hooks/useAppointments.js';
import StatusActions from '../../components/StatusActions.jsx';
import { ACTIVE } from '../../utils/presentation.js';

const FALLBACK_STUDENT = { name: 'Student', program: 'Student', email: '' };

function statusHelperCopy(appointment, isActive) {
    if (isActive) {
        return 'Choose the status that reflects this consultation.';
    }
    if (appointment.autoDeclined) {
        return 'The record is retained in your history.';
    }
    return `This consultation is ${appointment.status}. The record is retained in your history.`;
}

function ConsultationDetailsPage() {
    const { id } = useParams();
    const { loadConsultationDetails } = useFacultyWorkspace();
    const { state } = useLocation();
    const appointment = useAppointment();

    useEffect(function () {
        if (id && typeof loadConsultationDetails === 'function') {
            loadConsultationDetails(id);
        }
    }, [id, loadConsultationDetails]);

    if (!appointment || !appointment.slot) {
        return <MissingRecord />;
    }

    let safeAppointment = appointment;
    if (!appointment.student) {
        safeAppointment = Object.assign({}, appointment, { student: FALLBACK_STUDENT });
    }
    const isActive = ACTIVE.includes(appointment.status);
    const showActions = isActive || appointment.autoDeclined;
    let title = 'Consultation details';
    if (appointment.status === 'pending') {
        title = 'Consultation request';
    }
    const returnTo = (state && state.returnTo) || '/faculty/consultations';
    let returnState;
    if (state && state.returnScroll !== undefined) {
        returnState = { returnScroll: state.returnScroll };
    }

    return (
        <>
            <PageHead
                title={title}
                subtitle="Review the student’s topic and update the consultation status."
            />
            <div className="two-col consultation-detail-grid">
                <AppointmentSummary appointment={safeAppointment} />
                <aside className="card">
                    <h2>Update status</h2>
                    <p className="muted faculty-spaced">
                        {statusHelperCopy(appointment, isActive)}
                    </p>
                    {showActions && <StatusActions appointment={safeAppointment} />}
                    <div className="btn-row">
                        <Link className="btn block" to={returnTo} state={returnState}>
                            Back to consultations
                        </Link>
                    </div>
                </aside>
            </div>
        </>
    );
}

export default ConsultationDetailsPage;
