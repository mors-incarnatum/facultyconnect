import { Link } from 'react-router-dom';
import PageHead from '../../components/PageHead.jsx';
import AppointmentSummary from '../../components/AppointmentSummary.jsx';
import MissingRecord from '../../components/MissingRecord.jsx';
import { useAppointment } from '../../hooks/useAppointments.js';

const STATUS_TITLES = {
    confirmed: 'Request accepted',
    declined: 'Request declined',
    completed: 'Consultation completed',
    cancelled: 'Consultation cancelled',
    pending: 'Consultation request',
};

const FALLBACK_STUDENT = { name: 'Student', program: 'Student', email: '' };

export default function ConsultationUpdatedPage() {
    const a = useAppointment();
    if (!a || !a.slot) {
        return <MissingRecord />;
    }

    let safeAppointment = a;
    if (!a.student) {
        safeAppointment = Object.assign({}, a, { student: FALLBACK_STUDENT });
    }
    const title = STATUS_TITLES[a.status] || 'Consultation updated';

    return (
        <>
            <PageHead
                title={title}
                subtitle="The consultation status is shared with the student."
            />
            <AppointmentSummary appointment={safeAppointment}>
                <div className="notice">
                    This consultation is marked {a.status} in the appointment record.
                </div>
                <div className="btn-row">
                    <Link className="btn primary" to="/faculty/consultations">View consultations</Link>
                    <Link className="btn" to="/faculty">Faculty overview</Link>
                </div>
            </AppointmentSummary>
        </>
    );
}
