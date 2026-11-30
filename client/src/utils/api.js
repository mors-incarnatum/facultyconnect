const isFileProtocol =
    typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';

const rawBaseUrl =
    import.meta.env.VITE_API_BASE_URL ||
    (isFileProtocol ? 'http://localhost:5000/api' : '/api');

const resolvedBaseUrl =
    isFileProtocol && rawBaseUrl.startsWith('/')
        ? `http://localhost:5000${rawBaseUrl}`
        : rawBaseUrl;

export const API_BASE_URL = resolvedBaseUrl.replace(/\/+$/, '');
let csrfToken = '';
let authLocked = false;
let sessionExpiredHandler = null;
let authGeneration = 0;

export function setApiCsrfToken(token) {
    const next = typeof token === 'string' ? token : '';
    if (csrfToken !== next) authGeneration += 1;
    csrfToken = next;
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
    const requestGeneration = authGeneration;
    try {
        const response = await fetch(apiUrl(path), fetchOptions);
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        const text = await response.text();
        const { parsed, data } = parseJsonBody(text, contentType);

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
    if (status === 401) return 'Your session has ended. Sign in again to continue.';
    if (status === 403) return 'You do not have permission to complete this action.';
    if (status === 404) return 'This item is no longer available.';
    if (status === 409) return (data && data.error) || 'This request conflicts with a recent change. Review the details and try again.';
    if (status === 429) return 'Too many attempts. Wait a little while, then try again.';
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
