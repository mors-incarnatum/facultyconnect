export const MAX_PASSWORD_BYTES = 72;

function hasRequiredPasswordCharacters(password) {
    if (typeof password !== 'string') {
        return false;
    }
    if (password.length < 8) {
        return false;
    }
    return /\S/u.test(password);
}

export function newPasswordError(password) {
    if (!hasRequiredPasswordCharacters(password)) {
        return 'Use at least 8 characters, including a non-whitespace character.';
    }
    if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
        return 'Password is too long. Use a shorter password.';
    }
    return '';
}
