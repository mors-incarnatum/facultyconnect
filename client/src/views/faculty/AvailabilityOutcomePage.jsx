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
    const copy = removed
        ? OUTCOME_COPY.removed
        : OUTCOME_COPY.saved;
    const weeks = Number(state && state.weeks) || 4;
    const slot = state && state.slot;
    const published = Boolean(state && state.published);
    const horizonText = weeks === 1
        ? '1 week'
        : `${weeks} weeks`;

    return (
        <>
            <PageHead title={copy.title} subtitle={copy.subtitle} />
            <div className="notice">{copy.notice}</div>
            <div className="card faculty-spaced">
                {hasCompleteSlot(slot)
                ? (
                    <>
                        <h2>{copy.slotHeading}</h2>
                        <p className="faculty-spaced">
                            {fmtShort(slot.date)} · {fmtRange(slot.start, slot.end)}
                        </p>
                        <p className="muted">One appointment{slot.location
                            ? ` · ${slot.location}`
                            : ''}</p>
                    </>
                )
                : (
                    <p>
                        {published
                            ? `Weekly hours and date exceptions have been published for the next ${horizonText}.`
                            : 'Review your current published availability below.'}
                    </p>
                )}
                <div className="btn-row">
                    <Link className="btn primary" to="/faculty/availability/slots">Back to availability</Link>
                </div>
            </div>
        </>
    );
}
