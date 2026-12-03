import { Link, useLocation } from 'react-router-dom';

function AvailabilityTabs({ children }) {
    const { pathname } = useLocation();
    const normalized = pathname.replace(/\/+$/, '') || '/';
    const isWeekly = normalized === '/faculty/availability';
    const isSlots = normalized === '/faculty/availability/slots';

    let weeklyClassName = 'btn ';
    let weeklyAriaCurrent;
    if (isWeekly) {
        weeklyClassName = 'btn primary';
        weeklyAriaCurrent = 'page';
    }

    let slotsClassName = 'btn ';
    let slotsAriaCurrent;
    if (isSlots) {
        slotsClassName = 'btn primary';
        slotsAriaCurrent = 'page';
    }

    return (
        <nav className="availability-tabs" aria-label="Availability views">
            <Link
                className={weeklyClassName}
                to="/faculty/availability"
                aria-current={weeklyAriaCurrent}
            >
                Weekly hours &amp; exceptions
            </Link>
            <Link
                className={slotsClassName}
                to="/faculty/availability/slots"
                aria-current={slotsAriaCurrent}
            >
                Published slots
            </Link>
            {children}
        </nav>
    );
}

export default AvailabilityTabs;
