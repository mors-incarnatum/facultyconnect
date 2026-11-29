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
    try {
        const response = await fetch(apiUrl(path), fetchOptions);
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        const text = await response.text();
        const { parsed, data } = parseJsonBody(text, contentType);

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
                error: (data && data.error) || `Request failed (${response.status}).`,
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
    };
    return requestJson(path, fetchOptions);
}

export function postJson(path, body, options = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers);
    const fetchOptions = {
        method: 'POST',
        headers: headers,
        signal: options.signal,
    };
    if (body !== undefined) {
        fetchOptions.body = JSON.stringify(body);
    }
    return requestJson(path, fetchOptions);
}
