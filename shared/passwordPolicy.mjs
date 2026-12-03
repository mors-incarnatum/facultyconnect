export const MAX_PASSWORD_BYTES = 72;

export function newPasswordError(password) {
    if (typeof password !== 'string' || password.length < 8 || !/\S/u.test(password)) {
        return 'Use at least 8 characters, including a non-whitespace character.';
    }
    if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
        return 'Password is too long. Use a shorter password.';
    }
    return '';
}
