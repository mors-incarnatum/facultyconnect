import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { SEMESTER, UNIVERSITY } from '../../utils/presentation.js';
import Avatar from '../Avatar.jsx';

const NAV = {
    faculty: [
        { to: '/faculty', label: 'Overview', end: true },
        { to: '/faculty/availability', label: 'My availability' },
        { to: '/faculty/consultations', label: 'Consultations' },
        { to: '/faculty/profile', label: 'My profile' },
    ],
    student: [
        { to: '/student', label: 'Overview', end: true },
        { to: '/student/courses', label: 'My schedule' },
        { to: '/student/faculty', label: 'Find faculty', also: ['/student/request', '/student/booking-conflict'] },
        { to: '/student/appointments', label: 'My appointments' },
        { to: '/student/profile', label: 'My profile' },
    ],
};

function isNavActive(item, pathname) {
    if (item.end) {
        return pathname === item.to;
    }
    const paths = [item.to].concat(item.also || []);
    return paths.some(function (prefix) {
        return pathname.startsWith(prefix);
    });
}

export default function WorkspaceSidebar({ role, user, pathname, open, onToggle, onClose, onSignOut, logoutPending = false }) {
    const menuButtonRef = useRef(null);
    const navRef = useRef(null);
    const wasOpen = useRef(false);

    useEffect(function () {
        if (open && !wasOpen.current) {
            const firstLink = navRef.current?.querySelector('a');
            if (firstLink) {
                firstLink.focus({ preventScroll: true });
            }
        } else if (!open && wasOpen.current && menuButtonRef.current) {
            menuButtonRef.current.focus({ preventScroll: true });
        }
        wasOpen.current = open;
    }, [open]);

    useEffect(function () {
        if (!open) {
            return undefined;
        }
        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                onClose();
            }
        }
        window.addEventListener('keydown', handleKeyDown);
        return function () {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [open, onClose]);

    const items = NAV[role] || [];

    return (
        <aside className={`sidebar ${open
            ? 'open'
            : ''}`.trim()}>
            <div className="mobile-bar">
                <Link to={`/${role}`} className="brand">FacultyConnect</Link>
                <button
                    ref={menuButtonRef}
                    type="button"
                    className="btn sm"
                    aria-expanded={open}
                    aria-controls="workspace-primary-nav"
                    onClick={onToggle}
                >
                    {open
                        ? 'Close'
                        : 'Menu'}
                </button>
            </div>
            <div className="collapsible">
                <Link to={`/${role}`} className="brand">FacultyConnect</Link>
                <div className="brand-sub">{UNIVERSITY}</div>
                <hr />
                <div className="nav-label">{role} workspace</div>
                <nav
                    id="workspace-primary-nav"
                    ref={navRef}
                    className="nav"
                    aria-label="Primary"
                    onClick={onClose}
                >
                    {items.map(function (item) {
                        const active = isNavActive(item, pathname);
                        return (
                            <Link
                                key={item.to}
                                to={item.to}
                                className={active
                                    ? 'active'
                                    : ''}
                                aria-current={active
                                    ? 'page'
                                    : undefined}
                            >
                                {item.label}
                            </Link>
                        );
                    })}
                </nav>
                <div className="semester">
                    <strong>{SEMESTER}</strong>
                    <span>Academic consultation portal</span>
                </div>
            </div>
            <div className="sidebar-foot collapsible">
                <div className="sidebar-identity">
                    <Avatar person={user} size="sm" />
                    <div style={{ minWidth: 0 }}>
                        <div className="who" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {user.name}
                        </div>
                        <div className="role">{role === 'student'
                            ? 'Student'
                            : user.department}</div>
                    </div>
                </div>
                <Link to={`/${role}/help`} aria-current={pathname === `/${role}/help`
                    ? 'page'
                    : undefined}>
                    Help &amp; support
                </Link>
                <Link to="/about">
                    About &amp; libraries
                </Link>
                <button type="button" className="link-btn" onClick={onSignOut} disabled={logoutPending}>
                    {logoutPending
                        ? 'Signing out…'
                        : 'Sign out →'}
                </button>
                <p className="session-note">Connected workspace · changes saved to database.</p>
            </div>
        </aside>
    );
}
