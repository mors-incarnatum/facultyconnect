export function firstTruthy(...values) {
    return values.find(Boolean);
}

export function accountFailure(res, fallback) {
    const data = res.data || {};
    return {
        ok: false,
        code: firstTruthy(data.code, ''),
        error: firstTruthy(data.error, res.error, fallback),
        fieldErrors: firstTruthy(data.fieldErrors, data.errors, {}),
        status: res.status,
    };
}

export function isInvalidAccountResponse(res) {
    if (!res.ok) {
        return true;
    }
    if (!res.data) {
        return true;
    }
    return !res.data.ok;
}

export function isInvalidUserResponse(res) {
    return isInvalidAccountResponse(res) || !res.data.user;
}
