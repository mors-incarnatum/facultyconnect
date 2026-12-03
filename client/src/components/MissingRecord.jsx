import { Link } from 'react-router-dom';
import PageHead from './PageHead.jsx';
import StatusState from './StatusState.jsx';

export default function MissingRecord({ availability = false }) {
    let title = 'Consultation not found';
    let icon = 'calendar';
    let backTo = '/faculty/consultations';
    let backLabel = 'consultations';
    if (availability) {
        title = 'Time slot unavailable';
        icon = 'clock';
        backTo = '/faculty/availability/slots';
        backLabel = 'availability';
    }

    return (
        <>
            <PageHead title={title} />
            <StatusState
                tone="warning"
                icon={icon}
                eyebrow="Unavailable"
                title={title}
                as="h2"
                description="This record is no longer available in your workspace."
                actions={
                    <Link className="btn primary" to={backTo}>
                        Back to {backLabel}
                    </Link>
                }
            />
        </>
    );
}
