import { departments } from './presentation.js';
import { validateEmail, normalizeFieldErrors } from './validation.js';
import { newPasswordError } from '../../../shared/passwordPolicy.mjs';
import { CAMPUSES, YEAR_LEVELS } from '../../../shared/classSchedulePolicy.mjs';

function validateIdentityFields(account, emailTaken) {
    const errors = {};
    if (account.name.trim().length < 2) {
        errors.name = 'Enter a name with at least 2 characters.';
    } else if (account.name.trim().length > 100) {
        errors.name = 'Name must be 100 characters or fewer.';
    }
    const email = account.email.trim();
    if (!email) {
        errors.email = 'Enter your email address.';
    } else if (!validateEmail(email)) {
        errors.email = 'Enter a valid email address (maximum 254 characters).';
    } else if (emailTaken) {
        errors.email = 'An account with this email already exists.';
    }
    return errors;
}

function validateCredentials(account) {
    const errors = {};
    if (!account.password) {
        errors.password = 'Enter a password.';
    } else {
        const passwordError = newPasswordError(account.password);
        if (passwordError) errors.password = passwordError;
    }
    if (!account.confirm) {
        errors.confirm = 'Confirm your password.';
    } else if (account.password !== account.confirm) {
        errors.confirm = 'Passwords do not match.';
    }
    return errors;
}

export function validateAccountStep(account, emailTaken) {
    return Object.assign(
        validateIdentityFields(account, emailTaken),
        validateCredentials(account)
    );
}

function validateFacultyAcademicStep(academic) {
    const errors = {};
    if (!departments.includes(academic.department)) errors.department = 'Choose a department.';
    if (!CAMPUSES.includes(academic.campus)) errors.campus = 'Choose a campus.';
    return errors;
}

function validateStudentAcademicStep(academic) {
    const errors = {};
    if (academic.program.trim().length > 120) errors.program = 'Program must be 120 characters or fewer.';
    if (academic.yearLevel && !YEAR_LEVELS.includes(academic.yearLevel)) {
        errors.yearLevel = 'Choose a valid year level.';
    }
    return errors;
}

export function validateAcademicStep(role, academic) {
    if (role === 'faculty') {
        return validateFacultyAcademicStep(academic);
    }
    return validateStudentAcademicStep(academic);
}

function isBlockedByPendingDraft(step, role, hasPendingClassDraft) {
    if (step !== 2) return false;
    if (role !== 'faculty') return false;
    return hasPendingClassDraft;
}

export function getNextRegistrationStep({ step, role, account, emailTaken, academic, hasPendingClassDraft }) {
    if (step === 0) return { nextStep: 1 };
    let errors;
    if (step === 1) {
        errors = validateAccountStep(account, emailTaken);
    } else {
        errors = validateAcademicStep(role, academic);
    }
    if (Object.keys(errors).length) return { errors };
    if (isBlockedByPendingDraft(step, role, hasPendingClassDraft)) {
        return { error: 'Click Add or Save on your in-progress class entry before continuing, or click Skip for now.' };
    }
    return { nextStep: step + 1 };
}

export function getRegistrationSubmissionErrors(role, account, emailTaken, academic) {
    const accountErrors = validateAccountStep(account, emailTaken);
    if (Object.keys(accountErrors).length) return { step: 1, errors: accountErrors };
    const academicErrors = validateAcademicStep(role, academic);
    if (Object.keys(academicErrors).length) return { step: 2, errors: academicErrors };
    return null;
}

export function buildRegistrationPayload(role, account, academic) {
    const email = account.email.trim().toLowerCase();
    const common = {
        role,
        name: account.name.trim(),
        email,
        password: account.password,
        confirmPassword: account.confirm,
    };
    if (role === 'faculty') {
        return { ...common, department: academic.department, campus: academic.campus, classes: academic.classes };
    }
    return {
        ...common,
        program: academic.program.trim(),
        yearLevel: academic.yearLevel,
        sectionIds: academic.sectionIds,
    };
}

export function routeRegistrationFieldErrors(fieldErrors, fallbackError = '') {
    const errors = normalizeFieldErrors(fieldErrors);
    const accountFields = ['name', 'email', 'password', 'confirm'];
    const hasAccountField = accountFields.some(function (key) { return Boolean(errors[key]); });
    let step = 2;
    if (hasAccountField) {
        step = 1;
    }
    let error = '';
    if (fallbackError && !hasAccountField) {
        error = fallbackError;
    }
    return {
        step,
        errors,
        error,
    };
}

export function describeRegistrationFailure(result) {
    let fieldErrors = null;
    if (result.fieldErrors && Object.keys(result.fieldErrors).length) {
        fieldErrors = routeRegistrationFieldErrors(result.fieldErrors, result.error);
    }
    return {
        refreshCatalog: result.code === 'section_unavailable' || result.code === 'section_unassigned',
        fieldErrors,
        message: result.error || 'Unable to create your account. Try again.',
    };
}
