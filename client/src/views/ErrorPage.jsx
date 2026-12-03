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
    const code = offline
        ? 503
        : (ERROR_STATES[requestedCode]
            ? requestedCode
            : 404);
    const state = ERROR_STATES[code];
    const [defaultTitle, defaultDescription, defaultHint] = state;
    const title = offline
        ? 'You’re offline'
        : defaultTitle;
    const description = offline
        ? 'FacultyConnect can’t connect because this device is offline.'
        : defaultDescription;
    const hint = offline
        ? 'Reconnect to the internet, then try again.'
        : defaultHint;
    const primaryTo = recoveryTo || (code === 401
        ? '/login'
        : '/');
    const primaryLabel = recoveryLabel || (code === 401
        ? 'Sign in'
        : 'Return home');
    const actions = (
        <>
            {onRetry && <button type="button" className="btn primary" onClick={onRetry}>Try again</button>}
            {primaryTo === 'back'
                ? <button type="button" className="btn" onClick={() => navigate(-1)}>Go back</button>
                : <Link className={onRetry
                    ? 'btn'
                    : 'btn primary'} to={primaryTo}>{primaryLabel}</Link>}
        </>
    );

    return (
        <StatusState
            layout="page"
            tone={code === 409 || code === 429
                ? 'warning'
                : 'error'}
            icon={code === 408 || code === 502 || code === 503 || code === 504
                ? 'wifi-off'
                : 'alert'}
            eyebrow={offline
                ? 'No internet connection'
                : `Error ${code}`}
            title={title}
            description={description}
            hint={hint}
            actions={actions}
        />
    );
}
