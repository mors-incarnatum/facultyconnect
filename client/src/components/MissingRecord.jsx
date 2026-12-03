import { Link } from 'react-router-dom';
import PageHead from './PageHead.jsx';
import StatusState from './StatusState.jsx';

export default function MissingRecord({ availability = false }) {
    return (
        <>
            <PageHead
                title={availability
                    ? 'Time slot unavailable'
                    : 'Consultation not found'}
            />
            <StatusState
                tone="warning"
                icon={availability
                    ? 'clock'
                    : 'calendar'}
                eyebrow="Unavailable"
                title={availability
                    ? 'Time slot unavailable'
                    : 'Consultation not found'}
                as="h2"
                description="This record is no longer available in your workspace."
                actions={
                    <Link
                        className="btn primary"
                        to={availability
                            ? '/faculty/availability/slots'
                            : '/faculty/consultations'}
                    >
                        Back to {availability
                            ? 'availability'
                            : 'consultations'}
                    </Link>
                }
            />
        </>
    );
}
