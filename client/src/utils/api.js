import { readApiBody, responseError } from './apiResult.js';

export { parseJsonBody, responseError } from './apiResult.js';

const isFileProtocol = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
let sessionExpiredHandler = null;

export function setSessionExpiredHandler(handler) {
    sessionExpiredHandler = typeof handler === 'function'
        ? handler
        : null;
}

export function apiUrl(path) {
    const normalizedPath = path.startsWith('/')
        ? path
        : `/${path}`;
    return `${API_BASE_URL}${normalizedPath}`;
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
        const { parsed, data } = await readApiBody(response);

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
