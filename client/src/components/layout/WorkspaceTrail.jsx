import { Fragment } from 'react';
import { Link, useLocation } from 'react-router-dom';

const TRAIL_RULES = {
    student: [
        { pattern: /^\/student\/courses$/, section: 'My courses', parent: '/student/courses' },
        { pattern: /^\/student\/profile$/, section: 'My profile', parent: '/student/profile' },
        { pattern: /^\/student\/faculty$/, section: 'Find faculty', parent: '/student/faculty' },
        { pattern: /^\/student\/faculty\/calendar$/, section: 'Find faculty', parent: '/student/faculty', leaf: 'Calendar' },
        { pattern: /^\/student\/faculty\/[^/]+$/, section: 'Find faculty', parent: '/student/faculty', leaf: 'Faculty profile' },
        { pattern: /^\/student\/request$/, section: 'Find faculty', parent: '/student/faculty', leaf: 'Request consultation' },
        { pattern: /^\/student\/request\/submitted\/[^/]+$/, section: 'Find faculty', parent: '/student/faculty', leaf: 'Request submitted' },
        { pattern: /^\/student\/booking-conflict$/, section: 'Find faculty', parent: '/student/faculty', leaf: 'Booking conflict' },
        { pattern: /^\/student\/appointments$/, section: 'My appointments', parent: '/student/appointments' },
        { pattern: /^\/student\/appointments\/[^/]+\/edit-topic$/, section: 'My appointments', parent: '/student/appointments', leaf: 'Edit topic' },
        { pattern: /^\/student\/appointments\/[^/]+\/topic-updated$/, section: 'My appointments', parent: '/student/appointments', leaf: 'Topic updated' },
        { pattern: /^\/student\/appointments\/[^/]+\/delete-topic$/, section: 'My appointments', parent: '/student/appointments', leaf: 'Delete topic' },
        { pattern: /^\/student\/appointments\/[^/]+\/topic-deleted$/, section: 'My appointments', parent: '/student/appointments', leaf: 'Topic deleted' },
        { pattern: /^\/student\/appointments\/[^/]+\/cancel$/, section: 'My appointments', parent: '/student/appointments', leaf: 'Cancel appointment' },
        { pattern: /^\/student\/appointments\/[^/]+\/cancelled$/, section: 'My appointments', parent: '/student/appointments', leaf: 'Appointment cancelled' },
        { pattern: /^\/student\/help$/, section: 'Help & guide', parent: '/student/help' },
    ],
    faculty: [
        { pattern: /^\/faculty\/consultations$/, section: 'Consultations', parent: '/faculty/consultations' },
        { pattern: /^\/faculty\/consultations\/[^/]+$/, section: 'Consultations', parent: '/faculty/consultations', leaf: 'Consultation details' },
        { pattern: /^\/faculty\/consultations\/[^/]+\/updated$/, section: 'Consultations', parent: '/faculty/consultations', leaf: 'Consultation updated' },
        { pattern: /^\/faculty\/availability$/, section: 'My availability', parent: '/faculty/availability' },
        { pattern: /^\/faculty\/availability\/new$/, section: 'My availability', parent: '/faculty/availability', leaf: 'Add availability' },
        { pattern: /^\/faculty\/availability\/slots$/, section: 'My availability', parent: '/faculty/availability', leaf: 'Published slots' },
        { pattern: /^\/faculty\/availability\/[^/]+\/edit$/, section: 'My availability', parent: '/faculty/availability', leaf: 'Edit slot' },
        { pattern: /^\/faculty\/availability\/[^/]+\/remove$/, section: 'My availability', parent: '/faculty/availability', leaf: 'Remove slot' },
        { pattern: /^\/faculty\/availability\/saved$/, section: 'My availability', parent: '/faculty/availability', leaf: 'Availability saved' },
        { pattern: /^\/faculty\/availability\/removed$/, section: 'My availability', parent: '/faculty/availability', leaf: 'Slot removed' },
        { pattern: /^\/faculty\/profile$/, section: 'My profile', parent: '/faculty/profile' },
        { pattern: /^\/faculty\/help$/, section: 'Help & guide', parent: '/faculty/help' },
    ],
};

function resolveTrail(role, pathname) {
    const normalized = pathname.replace(/\/+$/, '') || '/';
    const rules = TRAIL_RULES[role] || [];
    return rules.find(function (rule) {
        return rule.pattern.test(normalized);
    }) || null;
}

export default function WorkspaceTrail({ role }) {
    const { pathname } = useLocation();
    const trail = resolveTrail(role, pathname);

    if (!trail) {
        return null;
    }

    const crumbs = [{ to: `/${role}`, label: 'Workspace' }];
    if (trail.leaf) {
        crumbs.push({ to: trail.parent, label: trail.section, ariaLabel: `Return to ${trail.section.toLowerCase()}` });
        crumbs.push({ label: trail.leaf });
    } else {
        crumbs.push({ label: trail.section });
    }

    return (
        <nav className="workspace-trail" aria-label="Breadcrumb">
            {crumbs.map(function (crumb, index) {
                const isLast = index === crumbs.length - 1;
                return (
                    <Fragment key={crumb.label}>
                        {index > 0 && <span aria-hidden="true">/</span>}
                        {isLast
                            ? (
                            <span aria-current="page">{crumb.label}</span>
                        )
                            : (
                            <Link to={crumb.to} aria-label={crumb.ariaLabel}>
                                {crumb.label}
                            </Link>
                        )}
                    </Fragment>
                );
            })}
        </nav>
    );
}
