import { Link } from 'react-router-dom';
import PageHead from './PageHead.jsx';
import StatusState from './StatusState.jsx';

function AppointmentNotFound() {
    return (
        <>
            <PageHead title="Appointment not found" />
            <StatusState
                tone="warning"
                icon="calendar"
                eyebrow="Not found"
                title="Appointment not found"
                as="h2"
                description="This appointment may have been cancelled or removed from your schedule."
                actions={<Link className="btn primary" to="/student/appointments">Back to my appointments</Link>}
            />
        </>
    );
}

export default AppointmentNotFound;
