import { Link, useLocation } from 'react-router-dom';

function AvailabilityTabs({ children }) {
    const { pathname } = useLocation();
    const normalized = pathname.replace(/\/+$/, '') || '/';
    const isWeekly = normalized === '/faculty/availability';
    const isSlots = normalized === '/faculty/availability/slots';

    return (
        <nav className="availability-tabs" aria-label="Availability views">
            <Link
                className={`btn ${isWeekly
                    ? 'primary'
                    : ''}`}
                to="/faculty/availability"
                aria-current={isWeekly
                    ? 'page'
                    : undefined}
            >
                Weekly hours &amp; exceptions
            </Link>
            <Link
                className={`btn ${isSlots
                    ? 'primary'
                    : ''}`}
                to="/faculty/availability/slots"
                aria-current={isSlots
                    ? 'page'
                    : undefined}
            >
                Published slots
            </Link>
            {children}
        </nav>
    );
}

export default AvailabilityTabs;
