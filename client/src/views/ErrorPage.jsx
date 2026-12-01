import { Link, useNavigate } from 'react-router-dom';
import StatusState from '../components/StatusState.jsx';

const ERROR_STATES = {
    400: ['Bad request', 'That request could not be completed.', 'Check the information and try again.'],
    401: ['Sign in required', 'Please sign in to continue.', 'Your account may need to be verified again.'],
    403: ['Access denied', 'You do not have permission to view this page.', 'Return to a workspace you can access.'],
    404: ['Page not found', 'We couldn’t find the page you requested.', 'The address may be incorrect or the page may have moved.'],
    405: ['Action not available', 'This action is not available here.', 'Return to FacultyConnect and choose an available action.'],
    408: ['Request timed out', 'The request took too long to complete.', 'Check your connection and try again.'],
    409: ['Schedule conflict', 'This request conflicts with a recent change.', 'Review the latest schedule before continuing.'],
    410: ['Page no longer available', 'This page is no longer available.', 'Return to your workspace for the latest information.'],
    413: ['File too large', 'This file is larger than the allowed size.', 'Choose a smaller file and try again.'],
    415: ['File type not supported', 'This file type can’t be used here.', 'Choose a supported file format and try again.'],
    422: ['Details need attention', 'We couldn’t use the information provided.', 'Review the details and try again.'],
    429: ['Please wait a moment', 'There have been too many requests in a short time.', 'Wait a little while, then try again.'],
    500: ['Something went wrong', 'An unexpected error interrupted this page.', 'Reload FacultyConnect or return to the home page.'],
    501: ['Feature unavailable', 'This feature is not available right now.', 'Return to FacultyConnect and choose another page.'],
    502: ['Service connection interrupted', 'FacultyConnect received an unexpected response.', 'Try again in a moment.'],
    503: ['Service temporarily unavailable', 'FacultyConnect is unable to load your workspace right now.', 'Check your connection and try again.'],
    504: ['Request timed out', 'The service took too long to respond.', 'Check your connection and try again.'],
};

export default function ErrorPage({ status = 404, variant, recoveryTo, recoveryLabel, onRetry }) {
    const navigate = useNavigate();
    const requestedCode = Number(status);
    const offline = variant === 'offline';
    const code = offline ? 503 : (ERROR_STATES[requestedCode] ? requestedCode : 404);
    const state = ERROR_STATES[code];
    const [defaultTitle, defaultDescription, defaultHint] = state;
    const title = offline ? 'You’re offline' : defaultTitle;
    const description = offline
        ? 'FacultyConnect can’t connect because this device is offline.'
        : defaultDescription;
    const hint = offline ? 'Reconnect to the internet, then try again.' : defaultHint;
    const primaryTo = recoveryTo || (code === 401 ? '/login' : '/');
    const primaryLabel = recoveryLabel || (code === 401 ? 'Sign in' : 'Return home');
    const actions = (
        <>
            {onRetry && <button type="button" className="btn primary" onClick={onRetry}>Try again</button>}
            {primaryTo === 'back'
                ? <button type="button" className="btn" onClick={() => navigate(-1)}>Go back</button>
                : <Link className={onRetry ? 'btn' : 'btn primary'} to={primaryTo}>{primaryLabel}</Link>}
        </>
    );

    return (
        <StatusState
            layout="page"
            tone={code === 409 || code === 429 ? 'warning' : 'error'}
            icon={code === 408 || code === 502 || code === 503 || code === 504 ? 'wifi-off' : 'alert'}
            eyebrow={offline ? 'No internet connection' : `Error ${code}`}
            title={title}
            description={description}
            hint={hint}
            actions={actions}
        />
    );
}
