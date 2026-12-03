import { Link } from 'react-router-dom';
import PageHead from '../../components/PageHead.jsx';
import StatusState from '../../components/StatusState.jsx';

export function RequestAvailabilityState({ checking, checkError, retry }) {
    return (
        <>
            <PageHead title="Request a consultation" subtitle={checkError || 'Checking availability…'} />
            {checking && (
                <StatusState
                    tone="loading"
                    title="Checking availability"
                    as="h2"
                    description="Checking current slot availability…"
                />
            )}
            {checkError && (
                <StatusState
                    tone="error"
                    icon="alert"
                    eyebrow="Availability check failed"
                    title="Could not verify slot"
                    as="h2"
                    description={checkError}
                    actions={
                        <>
                            <button className="btn primary" type="button" onClick={retry}>Try again</button>
                            <Link className="btn" to="/student/faculty">Find faculty</Link>
                        </>
                    }
                />
            )}
        </>
    );
}

export function RequestSelectionState() {
    return (
        <>
            <PageHead title="Request a consultation" subtitle="Choose a time first." />
            <StatusState
                tone="warning"
                icon="clock"
                eyebrow="Selection required"
                title="No time slot selected"
                as="h2"
                description="Please choose an available consultation slot before requesting an appointment."
                actions={<Link className="btn primary" to="/student/faculty">Find faculty →</Link>}
            />
        </>
    );
}
