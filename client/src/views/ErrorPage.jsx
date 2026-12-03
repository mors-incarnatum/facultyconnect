import { Link, useNavigate } from 'react-router-dom';
import StatusState from '../components/StatusState.jsx';

const ERROR_STATES = {
    400: ['Bad request', 'That request could not be completed.', 'Check the information and try again.'],
    401: ['Sign in required', 'Please sign in to continue.', 'Your account may need to be verified again.'],
    403: ['Access denied', 'You do not have permission to view this page.', 'Return to a workspace you can access.'],
    404: ['Page not found', 'We couldn’t find the page you requested.', 'The address may be incorrect or the page may have moved.'],
    409: ['Schedule conflict', 'This request conflicts with a recent change.', 'Review the latest schedule before continuing.'],
    500: ['Something went wrong', 'An unexpected error interrupted this page.', 'Reload FacultyConnect or return to the home page.'],
    503: ['Service temporarily unavailable', 'FacultyConnect is unable to load your workspace right now.', 'Check your connection and try again.'],
};

export default function ErrorPage({ status = 404, variant, recoveryTo, recoveryLabel, onRetry }) {
    const navigate = useNavigate();
    const requestedCode = Number(status);
    const offline = variant === 'offline';
    let code = 404;
    if (offline) {
        code = 503;
    } else if (ERROR_STATES[requestedCode]) {
        code = requestedCode;
    }
    const state = ERROR_STATES[code];
    const [defaultTitle, defaultDescription, defaultHint] = state;
    let title = defaultTitle;
    let description = defaultDescription;
    let hint = defaultHint;
    if (offline) {
        title = 'You’re offline';
        description = 'FacultyConnect can’t connect because this device is offline.';
        hint = 'Reconnect to the internet, then try again.';
    }
    let defaultPrimaryTo = '/';
    let defaultPrimaryLabel = 'Return home';
    if (code === 401) {
        defaultPrimaryTo = '/login';
        defaultPrimaryLabel = 'Sign in';
    }
    const primaryTo = recoveryTo || defaultPrimaryTo;
    const primaryLabel = recoveryLabel || defaultPrimaryLabel;
    let linkClass = 'btn primary';
    if (onRetry) {
        linkClass = 'btn';
    }
    let primaryAction = <Link className={linkClass} to={primaryTo}>{primaryLabel}</Link>;
    if (primaryTo === 'back') {
        primaryAction = <button type="button" className="btn" onClick={() => navigate(-1)}>Go back</button>;
    }
function isNetworkTimeoutStatus(code) {
    return new Set([408, 502, 503, 504]).has(code);
}

    const actions = (
        <>
            {onRetry && <button type="button" className="btn primary" onClick={onRetry}>Try again</button>}
            {primaryAction}
        </>
    );

    let tone = 'error';
    if (code === 409 || code === 429) {
        tone = 'warning';
    }
    let icon = 'alert';
    if (isNetworkTimeoutStatus(code)) {
        icon = 'wifi-off';
    }
    let eyebrow = `Error ${code}`;
    if (offline) {
        eyebrow = 'No internet connection';
    }

    return (
        <StatusState
            layout="page"
            tone={tone}
            icon={icon}
            eyebrow={eyebrow}
            title={title}
            description={description}
            hint={hint}
            actions={actions}
        />
    );
}
