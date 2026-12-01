const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
let sessionExpiredHandler = null;

export function setSessionExpiredHandler(handler) {
    sessionExpiredHandler = typeof handler === 'function' ? handler : null;
}

export function apiUrl(path) {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${API_BASE_URL}${normalizedPath}`;
}

export function parseJsonBody(text, contentType) {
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

export function responseError(status, data) {
    if (data && typeof data.error === 'string' && data.error) return data.error;
    if (status === 401) return 'Your session has ended. Sign in again to continue.';
    if (status === 403) return 'You do not have permission to complete this action.';
    if (status === 404) return 'This item is no longer available.';
    if (status === 409) return 'This request conflicts with a recent change. Review the details and try again.';
    if (status >= 500) return 'The service is temporarily unavailable. Please try again.';
    return (data && data.error) || `Request failed (${status}).`;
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

    try {
        const response = await fetch(apiUrl(path), fetchOptions);
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        const text = await response.text();
        const { parsed, data } = parseJsonBody(text, contentType);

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
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers);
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
