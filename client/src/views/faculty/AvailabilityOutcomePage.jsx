import { Link, useLocation } from 'react-router-dom';
import PageHead from '../../components/PageHead.jsx';
import { fmtShort, fmtRange } from '../../utils/format.js';

const OUTCOME_COPY = {
    removed: {
        title: 'Time slot removed',
        subtitle: 'This selected slot has been removed from published availability.',
        notice: 'Removal complete',
        slotHeading: 'Removed consultation slot',
    },
    saved: {
        title: 'Availability saved',
        subtitle: 'Your consultation schedules are ready for students to view.',
        notice: 'Your availability is up to date',
        slotHeading: 'Published consultation slot',
    },
};

function hasCompleteSlot(slot) {
    return Boolean(slot && slot.date && slot.start && slot.end);
}

export default function AvailabilityOutcomePage({ removed = false }) {
    const { state } = useLocation();
    let copy = OUTCOME_COPY.saved;
    if (removed) {
        copy = OUTCOME_COPY.removed;
    }
    const weeks = Number(state && state.weeks) || 4;
    const slot = state && state.slot;
    const published = Boolean(state && state.published);
    let horizonText = `${weeks} weeks`;
    if (weeks === 1) {
        horizonText = '1 week';
    }

    let cardContent;
    if (hasCompleteSlot(slot)) {
        let locationSuffix = '';
        if (slot.location) {
            locationSuffix = ` · ${slot.location}`;
        }
        cardContent = (
            <>
                <h2>{copy.slotHeading}</h2>
                <p className="faculty-spaced">
                    {fmtShort(slot.date)} · {fmtRange(slot.start, slot.end)}
                </p>
                <p className="muted">One appointment{locationSuffix}</p>
            </>
        );
    } else {
        let fallbackMessage = 'Review your current published availability below.';
        if (published) {
            fallbackMessage = `Weekly hours and date exceptions have been published for the next ${horizonText}.`;
        }
        cardContent = <p>{fallbackMessage}</p>;
    }

    return (
        <>
            <PageHead title={copy.title} subtitle={copy.subtitle} />
            <div className="notice">{copy.notice}</div>
            <div className="card faculty-spaced">
                {cardContent}
                <div className="btn-row">
                    <Link className="btn primary" to="/faculty/availability/slots">Back to availability</Link>
                </div>
            </div>
        </>
    );
}
