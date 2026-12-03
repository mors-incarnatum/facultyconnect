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

function hasStringError(data) {
    if (!data) {
        return false;
    }
    if (typeof data.error !== 'string') {
        return false;
    }
    return Boolean(data.error);
}

export function responseError(status, data) {
    if (hasStringError(data)) return data.error;
    if (status === 401) return 'Your session has ended. Sign in again to continue.';
    if (status === 403) return 'You do not have permission to complete this action.';
    if (status === 404) return 'This item is no longer available.';
    if (status === 409) return 'This request conflicts with a recent change. Review the details and try again.';
    if (status >= 500) return 'The service is temporarily unavailable. Please try again.';
    return (data && data.error) || `Request failed (${status}).`;
}

export async function readApiBody(response) {
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const text = await response.text();
    return parseJsonBody(text, contentType);
}
