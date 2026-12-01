const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
let csrfToken = '';
let authLocked = false;
let sessionExpiredHandler = null;
let authGeneration = 0;
let sessionIdentity = '';

export function setApiCsrfToken(token) {
    const next = typeof token === 'string' ? token : '';
    if (csrfToken !== next) authGeneration += 1;
    csrfToken = next;
}

export function setApiSessionIdentity(identity) {
    const next = identity && identity.id && identity.role
        ? `${identity.role}:${identity.id}`
        : '';
    if (sessionIdentity !== next) authGeneration += 1;
    sessionIdentity = next;
}

export function setApiAuthLocked(locked) {
    const next = Boolean(locked);
    if (authLocked !== next) authGeneration += 1;
    authLocked = next;
}

export function setSessionExpiredHandler(handler) {
    sessionExpiredHandler = typeof handler === 'function' ? handler : null;
}

export function apiUrl(path) {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${API_BASE_URL}${normalizedPath}`;
}

function parseJsonBody(text, contentType) {
    if (!text || !text.trim()) {
        return { parsed: true, data: null };
    }
    if (!contentType.includes('application/json')) {
        return { parsed: false, data: null };
    }
    try {
        return { parsed: true, data: JSON.parse(text) };
    } catch (err) {
        return { parsed: false, data: null };
    }
}

async function requestJson(path, fetchOptions) {
    if (isFileProtocol) {
        return {
            ok: false,
            status: 0,
            data: null,
            error: 'Open FacultyConnect at http://localhost:3000 to sign in and use the workspace.',
        };
    }
    let requestGeneration = authGeneration;
    try {
        let response = await fetch(apiUrl(path), fetchOptions);
        let contentType = (response.headers.get('content-type') || '').toLowerCase();
        let text = await response.text();
        let { parsed, data } = parseJsonBody(text, contentType);

        // Refresh and retry only when the server identifies a stale CSRF token.
        if (fetchOptions.method === 'POST' && response.status === 403 && data && data.code === 'CSRF_INVALID'
            && path !== '/login' && path !== '/register' && sessionIdentity) {
            const expectedIdentity = sessionIdentity;
            const expectedGeneration = authGeneration;
            const sessionResponse = await fetch(apiUrl('/session'), {
                method: 'GET',
                credentials: 'include',
                cache: 'no-store',
            });
            const sessionType = (sessionResponse.headers.get('content-type') || '').toLowerCase();
            const sessionText = await sessionResponse.text();
            const sessionBody = parseJsonBody(sessionText, sessionType);
            const actor = sessionBody.data && sessionBody.data.user;
            const refreshedIdentity = actor && actor.role && actor.id ? `${actor.role}:${actor.id}` : '';
            if (sessionResponse.ok && sessionBody.parsed && sessionBody.data && sessionBody.data.authenticated
                && expectedIdentity === refreshedIdentity && expectedIdentity === sessionIdentity
                && expectedGeneration === authGeneration && sessionBody.data.csrfToken) {
                setApiCsrfToken(sessionBody.data.csrfToken);
                requestGeneration = authGeneration;
                const retryOptions = Object.assign({}, fetchOptions, {
                    headers: Object.assign({}, fetchOptions.headers, { 'X-CSRF-Token': csrfToken }),
                });
                response = await fetch(apiUrl(path), retryOptions);
                contentType = (response.headers.get('content-type') || '').toLowerCase();
                text = await response.text();
                ({ parsed, data } = parseJsonBody(text, contentType));
            }
        }

        if (requestGeneration !== authGeneration) {
            return { ok: false, status: 0, data: null, error: '', aborted: true };
        }
        if (response.status === 401 && !/^\/(login|register|session|logout)(\/|\?|$)/.test(path) && sessionExpiredHandler) {
            sessionExpiredHandler();
        }

        if (!parsed) {
            return {
                ok: false,
                status: response.status,
                data: null,
                error: 'Unexpected response from the server.',
            };
        }

        if (!response.ok) {
            return {
                ok: false,
                status: response.status,
                data: data,
                error: responseError(response.status, data),
            };
        }

        return {
            ok: true,
            status: response.status,
            data: data,
            error: '',
        };
    } catch (err) {
        if (err && err.name === 'AbortError') {
            return {
                ok: false,
                status: 0,
                data: null,
                error: '',
                aborted: true,
            };
        }
        return {
            ok: false,
            status: 0,
            data: null,
            error: 'Unable to reach the server.',
        };
    }
}

function responseError(status, data) {
    if (status === 429) {
        const retryAfter = Number(data && data.retryAfterSeconds);
        const message = (data && data.error) || 'Too many attempts. Wait a little while, then try again.';
        return Number.isFinite(retryAfter) && retryAfter > 0 && !message.includes(`${retryAfter} second`)
            ? `${message} Try again in ${retryAfter} seconds.`
            : message;
    }
    if (data && typeof data.error === 'string' && data.error) return data.error;
    if (status === 401) return 'Your session has ended. Sign in again to continue.';
    if (status === 403) return 'You do not have permission to complete this action.';
    if (status === 404) return 'This item is no longer available.';
    if (status === 409) return 'This request conflicts with a recent change. Review the details and try again.';
    if (status >= 500) return 'The service is temporarily unavailable. Please try again.';
    return (data && data.error) || `Request failed (${status}).`;
}

export function getJson(path, options = {}) {
    const fetchOptions = {
        method: 'GET',
        headers: options.headers,
        signal: options.signal,
        credentials: 'include',
        cache: options.cache || 'no-store',
    };
    return requestJson(path, fetchOptions);
}

export function postJson(path, body, options = {}) {
    if (authLocked && path !== '/logout') {
        return Promise.resolve({
            ok: false,
            status: 0,
            data: null,
            error: 'Sign out is still being confirmed. Retry sign out before making changes.',
        });
    }
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers);
    if (csrfToken && !['/login', '/register'].includes(path)) {
        headers['X-CSRF-Token'] = csrfToken;
    }
    const fetchOptions = {
        method: 'POST',
        headers: headers,
        signal: options.signal,
        credentials: 'include',
    };
    if (body !== undefined) {
        fetchOptions.body = JSON.stringify(body);
    }
    return requestJson(path, fetchOptions);
}
