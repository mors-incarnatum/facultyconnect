const classPolicy = require('../../../shared/classSchedulePolicy.mjs');
const { newPasswordError } = require('../../../shared/passwordPolicy.mjs');
const primitives = require('./primitives.js');

const MAX_PASSWORD_BYTES = 1024;
const PHOTO_DATA_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const AVATAR_PATH_PATTERN = /^\/avatars\/[A-Za-z0-9._-]+$/;

const FACULTY_PROFILE_TEXT_SPECS = [
    { key: 'office', max: 120, message: 'Office location must be 120 characters or fewer.' },
    { key: 'bio', max: 600, message: 'Bio must be 600 characters or fewer.' },
    { key: 'education', max: 240, message: 'Education must be 240 characters or fewer.' },
    { key: 'motto', max: 200, message: 'Motto must be 200 characters or fewer.' },
    { key: 'consultationStyle', max: 240, message: 'Consultation style must be 240 characters or fewer.' },
    { key: 'consultationTip', max: 400, message: 'Consultation tip must be 400 characters or fewer.' }
];

const FACULTY_DISALLOWED_FIELDS = [
    { key: 'program', allowEmptyString: true, message: 'Program is only available for student accounts.' },
    { key: 'yearLevel', allowEmptyString: true, message: 'Year level is only available for student accounts.' },
    { key: 'sectionIds', allowEmptyString: false, message: 'Course section selection is only available for student accounts.' },
    { key: 'preservedSectionIds', allowEmptyString: false, message: 'preservedSectionIds is no longer supported.' }
];

const STUDENT_DISALLOWED_FIELDS = [
    { key: 'department', allowEmptyString: true, message: 'Department is only available for faculty accounts.' },
    { key: 'campus', allowEmptyString: true, message: 'Campus is only available for faculty accounts.' },
    { key: 'classes', allowEmptyString: false, message: 'Class row creation is only available for faculty accounts.' },
    { key: 'preservedSectionIds', allowEmptyString: false, message: 'preservedSectionIds is no longer supported.' }
];

const STUDENT_ACADEMIC_DISALLOWED = [
    { key: 'classes', allowEmptyString: false, message: 'Class row creation is only available for faculty accounts.' },
    { key: 'preservedSectionIds', allowEmptyString: false, message: 'preservedSectionIds is no longer supported.' }
];

const FACULTY_ACADEMIC_DISALLOWED = [
    { key: 'sectionIds', allowEmptyString: false, message: 'Course section selection is only available for student accounts.' },
    { key: 'preservedSectionIds', allowEmptyString: false, message: 'preservedSectionIds is no longer supported.' }
];

function isValidPasswordInput(value) {
    if (typeof value !== 'string' || !value) {
        return false;
    }
    return Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES;
}

function isOptionalTrimmedWithin(value, maxLen) {
    if (value === undefined) {
        return true;
    }
    return typeof value === 'string' && value.trim().length <= maxLen;
}

function isOptionalEnumValue(value, allowed) {
    if (value === undefined || value === '') {
        return true;
    }
    if (typeof value !== 'string') {
        return false;
    }
    return allowed.includes(value.trim());
}

function isValidSectionIdList(sectionIds) {
    if (!Array.isArray(sectionIds)) {
        return false;
    }
    if (sectionIds.length > classPolicy.MAX_CLASS_ROWS) {
        return false;
    }
    return sectionIds.every(function (id) { return primitives.isValidId(id); });
}

function validateSectionIds(sectionIds) {
    if (!isValidSectionIdList(sectionIds)) {
        return 'Use valid course section IDs.';
    }
    return null;
}

function isAllowedAvatarValue(value) {
    if (value === undefined || value === '') {
        return true;
    }
    if (typeof value !== 'string') {
        return false;
    }
    if (classPolicy.AVATAR_PRESETS.includes(value)) {
        return true;
    }
    return AVATAR_PATH_PATTERN.test(value);
}

function isValidPhotoData(value) {
    if (value === undefined) {
        return true;
    }
    if (typeof value !== 'string' || value.length > 56000) {
        return false;
    }
    return PHOTO_DATA_PATTERN.test(value);
}

function isValidSpecialties(value) {
    if (value === undefined) {
        return true;
    }
    if (!Array.isArray(value) || value.length > 12) {
        return false;
    }
    return value.every(function (item) {
        return primitives.isTrimmedLengthBetween(item, 1, 60);
    });
}

function fieldsOrNull(fields) {
    if (Object.keys(fields).length) {
        return fields;
    }
    return null;
}

function emailCheck(body) {
    if (primitives.checkEmail(body.email)) {
        return null;
    }
    return { email: 'Enter a valid email address.' };
}

function loginCheck(body) {
    const fields = {};
    if (!primitives.checkEmail(body.email)) {
        fields.email = 'Enter a valid email address.';
    }
    if (!isValidPasswordInput(body.password)) {
        fields.password = 'Enter a valid password.';
    }
    return fieldsOrNull(fields);
}

function checkBaseRegistrationFields(body, fields) {
    if (!['student', 'faculty'].includes(body.role)) {
        fields.role = 'Choose a supported account type.';
    }
    if (!primitives.isTrimmedLengthBetween(body.name, 2, 100)) {
        fields.name = 'Enter a name between 2 and 100 characters.';
    }
    if (!primitives.checkEmail(body.email)) {
        fields.email = 'Enter a valid email address.';
    }
    const passwordError = newPasswordError(body.password);
    if (passwordError) {
        fields.password = passwordError;
    }
    if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== body.password) {
        fields.confirmPassword = 'Passwords must match.';
    }
}

function isDisallowedFieldPresent(value, spec) {
    if (value === undefined) {
        return false;
    }
    if (spec.allowEmptyString && value === '') {
        return false;
    }
    return true;
}

function rejectDisallowedFields(body, specs, fields) {
    specs.forEach(function (spec) {
        const value = body[spec.key];
        if (isDisallowedFieldPresent(value, spec)) {
            fields[spec.key] = spec.message;
        }
    });
}

function checkFacultyRegistrationFields(body, fields) {
    if (typeof body.department !== 'string' || !classPolicy.DEPARTMENTS.includes(body.department.trim())) {
        fields.department = 'Choose a valid department.';
    }
    if (!isOptionalEnumValue(body.campus, classPolicy.CAMPUSES)) {
        fields.campus = 'Choose Manila or Laguna.';
    }
    rejectDisallowedFields(body, FACULTY_DISALLOWED_FIELDS, fields);
    if (body.classes !== undefined) {
        const classError = classPolicy.validateClassRows(body.classes);
        if (classError) {
            fields.classes = classError;
        }
    }
}

function checkStudentAcademicFields(body, fields) {
    if (!isOptionalTrimmedWithin(body.program, 120)) {
        fields.program = 'Enter a program name of 120 characters or fewer.';
    }
    if (!isOptionalEnumValue(body.yearLevel, classPolicy.YEAR_LEVELS)) {
        fields.yearLevel = 'Choose a valid year level.';
    }
    if (body.sectionIds !== undefined) {
        const sectionError = validateSectionIds(body.sectionIds);
        if (sectionError) {
            fields.sectionIds = sectionError;
        }
    }
}

function checkStudentRegistrationFields(body, fields) {
    rejectDisallowedFields(body, STUDENT_DISALLOWED_FIELDS, fields);
    checkStudentAcademicFields(body, fields);
}

const REGISTRATION_ROLE_CHECKS = {
    faculty: checkFacultyRegistrationFields,
    student: checkStudentRegistrationFields
};

function registrationCheck(body) {
    const fields = {};
    checkBaseRegistrationFields(body, fields);
    REGISTRATION_ROLE_CHECKS[body.role]?.(body, fields);
    return fieldsOrNull(fields);
}

function checkBaseProfileFields(body, fields) {
    if (!primitives.isTrimmedLengthBetween(body.name, 2, 100)) {
        fields.name = 'Enter a name between 2 and 100 characters.';
    }
    if (!isOptionalTrimmedWithin(body.pronouns, 40)) {
        fields.pronouns = 'Pronouns must be 40 characters or fewer.';
    }
    if (!isAllowedAvatarValue(body.avatar)) {
        fields.avatar = 'Choose a valid avatar option.';
    }
    if (!isValidPhotoData(body.photoData)) {
        fields.photoData = 'Choose a JPEG photo no larger than 40 KiB.';
    }
    if (body.photoData !== undefined && body.avatar !== undefined) {
        fields.photoData = 'Choose either a photo upload or an avatar preset.';
        fields.avatar = 'Choose either a photo upload or an avatar preset.';
    }
}

function checkFacultyProfileFields(body, fields) {
    if (body.offersGeneralConsultations !== undefined && typeof body.offersGeneralConsultations !== 'boolean') {
        fields.offersGeneralConsultations = 'Choose whether to offer general consultations.';
    }
    FACULTY_PROFILE_TEXT_SPECS.forEach(function (spec) {
        if (!isOptionalTrimmedWithin(body[spec.key], spec.max)) {
            fields[spec.key] = spec.message;
        }
    });
    if (!isValidSpecialties(body.specialties)) {
        fields.specialties = 'Enter up to 12 specialties, each 60 characters or fewer.';
    }
}

function profileUpdateCheck(role) {
    return function (body) {
        const fields = {};
        checkBaseProfileFields(body, fields);
        PROFILE_ROLE_CHECKS[role]?.(body, fields);
        return fieldsOrNull(fields);
    };
}

const PROFILE_ROLE_CHECKS = { faculty: checkFacultyProfileFields };

function checkFacultyAcademicFields(body, fields) {
    if (typeof body.department !== 'string' || !classPolicy.DEPARTMENTS.includes(body.department.trim())) {
        fields.department = 'Choose a valid department.';
    }
    if (typeof body.campus !== 'string' || !classPolicy.CAMPUSES.includes(body.campus.trim())) {
        fields.campus = 'Choose Manila or Laguna.';
    }
    rejectDisallowedFields(body, FACULTY_ACADEMIC_DISALLOWED, fields);
    if (body.classes !== undefined) {
        const classError = classPolicy.validateClassRows(body.classes);
        if (classError) {
            fields.classes = classError;
        }
    }
}

function academicUpdateCheck(role) {
    return function (body) {
        const fields = {};
        ACADEMIC_ROLE_CHECKS[role]?.(body, fields);
        return fieldsOrNull(fields);
    };
}

const ACADEMIC_ROLE_CHECKS = {
    student: function (body, fields) {
        rejectDisallowedFields(body, STUDENT_ACADEMIC_DISALLOWED, fields);
        checkStudentAcademicFields(body, fields);
    },
    faculty: checkFacultyAcademicFields
};

function passwordChangeCheck(body) {
    const fields = {};
    if (!isValidPasswordInput(body.currentPassword)) {
        fields.currentPassword = 'Enter your current password.';
    }
    const passwordError = newPasswordError(body.newPassword);
    if (passwordError) {
        fields.newPassword = passwordError;
    } else if (body.newPassword === body.currentPassword) {
        fields.newPassword = 'Choose a new password different from your current password.';
    }
    if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== body.newPassword) {
        fields.confirmPassword = 'Passwords must match.';
    }
    return fieldsOrNull(fields);
}

module.exports = {
    emailCheck: emailCheck,
    loginCheck: loginCheck,
    registrationCheck: registrationCheck,
    profileUpdateCheck: profileUpdateCheck,
    academicUpdateCheck: academicUpdateCheck,
    passwordChangeCheck: passwordChangeCheck
};
