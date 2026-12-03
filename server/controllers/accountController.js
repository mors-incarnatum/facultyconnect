const db = require('../config/db.js');
const User = require('../models/UserModel.js');
const Student = require('../models/StudentModel.js');
const Faculty = require('../models/FacultyModel.js');
const CourseSection = require('../models/CourseSectionModel.js');
const projections = require('../utils/projections.js');
const credentials = require('../utils/credentials.js');
const courseSectionSync = require('../services/courseSectionService.js');
const serializeSlotWrite = require('../utils/serializeSlotWrite.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');
const sessionAuth = require('../middleware/sessionAuth.js');
const { clearSessionCookie } = require('../config/sessionStore.js');
const sharp = require('sharp');
const { randomUUID } = require('node:crypto');

const PHOTO_MAX_BYTES = 40 * 1024;
const PHOTO_DATA_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

function getProfilePhotoEncoding(value) {
    if (typeof value !== 'string') {
        return null;
    }
    const match = PHOTO_DATA_URL.exec(value);
    if (match) {
        return match[1];
    }
    return null;
}

function isValidProfilePhotoBytes(bytes, encoded) {
    if (bytes.length <= 0) {
        return false;
    }
    if (bytes.length > PHOTO_MAX_BYTES) {
        return false;
    }
    return bytes.toString('base64') === encoded;
}

function parseProfilePhoto(value) {
    const encoded = getProfilePhotoEncoding(value);
    if (!encoded) {
        throw new Error('Invalid profile photo.');
    }

    const bytes = Buffer.from(encoded, 'base64');
    if (!isValidProfilePhotoBytes(bytes, encoded)) {
        throw new Error('Invalid profile photo.');
    }
    return bytes;
}

function hasValidProfilePhotoMetadata(metadata) {
    if (metadata.format !== 'jpeg') {
        return false;
    }
    if (metadata.width <= 0 || metadata.height <= 0) {
        return false;
    }
    if (metadata.width > 256 || metadata.height > 256) {
        return false;
    }
    return true;
}

async function compressProfilePhoto(bytes) {
    for (const quality of [80, 70, 60, 50]) {
        const output = await sharp(bytes, { limitInputPixels: 65536 }).rotate()
            .resize({ width: 256, height: 256, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality }).toBuffer();
        if (output.length <= PHOTO_MAX_BYTES) {
            return output;
        }
    }
    throw new Error('Invalid profile photo.');
}

async function decodeProfilePhoto(value) {
    const bytes = parseProfilePhoto(value);
    const metadata = await sharp(bytes, { limitInputPixels: 65536 }).metadata();
    if (!hasValidProfilePhotoMetadata(metadata)) {
        throw new Error('Invalid profile photo.');
    }
    return compressProfilePhoto(bytes);
}

function modelForRole(role) {
    if (role === 'faculty') {
        return Faculty;
    }
    return Student;
}

function trimmedString(value, fallback) {
    if (typeof value === 'string' && value.trim()) {
        return value.trim();
    }
    if (fallback !== undefined) {
        return fallback;
    }
    return '';
}

function actorRole(req) {
    if (req.actor && req.actor.role === 'faculty') {
        return 'faculty';
    }
    return 'student';
}

async function enrichSectionsWithFaculty(sections, session) {
    if (!Array.isArray(sections) || !sections.length) {
        return [];
    }
    const facultyIds = Array.from(new Set(sections.map(function (sec) { return sec.facultyId; }).filter(Boolean)));
    let facultyDocs = [];
    if (facultyIds.length) {
        facultyDocs = await db.findMany(
            Faculty,
            { id: { $in: facultyIds } },
            'id name department avatar -_id',
            { lean: true, session: session }
        );
    }
    const facultyById = {};
    facultyDocs.forEach(function (f) {
        facultyById[f.id] = f;
    });

    return sections.map(function (sec) {
        let fac = null;
        if (sec.facultyId) {
            fac = facultyById[sec.facultyId];
        }
        let facultyName = '';
        let facultyDepartment = '';
        let facultyAvatar = '';
        if (fac) {
            facultyName = fac.name;
            facultyDepartment = fac.department;
            facultyAvatar = fac.avatar;
        }
        return Object.assign({}, sec, {
            facultyName: facultyName,
            facultyDepartment: facultyDepartment,
            facultyAvatar: facultyAvatar
        });
    });
}

function getStudentSectionIds(value) {
    if (Array.isArray(value)) {
        return value;
    }
    return [];
}

function getStudentAcademicUpdate(body, sectionIds) {
    const program = trimmedString(body.program, 'Undeclared');
    const yearLevel = trimmedString(body.yearLevel);

    return {
        $set: {
            program: program,
            yearLevel: yearLevel,
            enrolledTerm: classPolicy.CURRENT_TERM,
            enrolledSectionIds: sectionIds
        }
    };
}

function academicConflictResponse(syncResult, fallbackStatus) {
    return {
        status: syncResult.status || fallbackStatus,
        body: {
            ok: false,
            code: syncResult.code,
            error: syncResult.error,
            fieldErrors: syncResult.fieldErrors || {}
        }
    };
}

async function updateAcademicProfile(model, actorId, update, session) {
    const filter = { id: actorId };
    const result = await db.updateOne(model, filter, update, { session: session });
    if (result.matchedCount !== 1) {
        throw new Error('Academic profile update did not match an account.');
    }
    return await db.findOne(model, filter, projections.USER_SUMMARY_PROJECTION, { lean: true, session: session });
}

async function updateStudentAcademicDetails(actorId, body, session) {
    const student = await db.findOne(Student, { id: actorId }, projections.USER_SUMMARY_PROJECTION, { lean: true, session: session });
    if (!student) {
        return { status: 404, body: { ok: false, error: 'Student account not found.' } };
    }

    const syncResult = await courseSectionSync.syncStudentSelectedSections({
        studentId: actorId,
        term: classPolicy.CURRENT_TERM,
        sectionIds: getStudentSectionIds(body.sectionIds),
        previousSectionIds: getStudentSectionIds(student.enrolledSectionIds),
        session: session
    });
    if (!syncResult.ok) {
        return academicConflictResponse(syncResult, 400);
    }

    const updated = await updateAcademicProfile(Student, actorId, getStudentAcademicUpdate(body, syncResult.sectionIds), session);
    const courseSections = await enrichSectionsWithFaculty(syncResult.enrolledSections, session);
    return {
        status: 200,
        body: { ok: true, user: updated, courseSections: courseSections, warnings: syncResult.warnings }
    };
}

async function updateFacultyAcademicDetails(actorId, body, session) {
    const readOptions = { lean: true, session: session };
    const faculty = await db.findOne(Faculty, { id: actorId }, projections.USER_SUMMARY_PROJECTION, readOptions);
    if (!faculty) {
        return { status: 404, body: { ok: false, error: 'Faculty account not found.' } };
    }

    let classes = [];
    if (Array.isArray(body.classes)) {
        classes = body.classes;
    }
    const syncResult = await courseSectionSync.syncFacultyClasses({
        facultyId: actorId,
        term: classPolicy.CURRENT_TERM,
        classes: classes,
        session: session
    });
    if (!syncResult.ok) {
        return academicConflictResponse(syncResult, 409);
    }

    const updated = await updateAcademicProfile(Faculty, actorId, {
        $set: { department: body.department.trim(), campus: body.campus.trim() }
    }, session);
    const courseSections = await db.findMany(
        CourseSection,
        { facultyId: actorId, term: classPolicy.CURRENT_TERM },
        '-_id -__v',
        readOptions
    );
    return { status: 200, body: { ok: true, user: updated, courseSections: courseSections } };
}

async function saveAcademicDetails(updateDetails, actorId, body) {
    let result;
    await db.transaction(async function (session) {
        result = await updateDetails(actorId, body, session);
    });
    return result;
}

const accountController = {
    /* loads the authenticated user's full profile and linked CourseSection records */
    getProfile: validation.withValidation([
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const Model = modelForRole(req.actor.role);
            const user = await db.findOne(Model, { id: req.actor.id }, projections.USER_SUMMARY_PROJECTION, { lean: true });
            if (!user) {
                return res.status(404).send({ ok: false, error: 'Account not found.' });
            }

            let courseSections = [];
            if (req.actor.role === 'student') {
                const sectionIds = getStudentSectionIds(user.enrolledSectionIds);
                let rawSections = [];
                if (sectionIds.length) {
                    rawSections = await db.findMany(
                        CourseSection,
                        { id: { $in: sectionIds }, term: user.enrolledTerm || classPolicy.CURRENT_TERM },
                        '-_id -__v',
                        { lean: true }
                    );
                }
                courseSections = await enrichSectionsWithFaculty(rawSections);
            } else {
                user.offersGeneralConsultations = user.offersGeneralConsultations === true;
                courseSections = await db.findMany(
                    CourseSection,
                    { facultyId: req.actor.id, term: classPolicy.CURRENT_TERM },
                    '-_id -__v',
                    { lean: true }
                );
            }

            return res.send({
                ok: true,
                user: user,
                courseSections: courseSections
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load profile details.');
        }
    }),

    /* updates the signed-in user's personal or faculty directory profile details */
    postUpdateProfile: validation.withValidation(function (req) {
        const role = actorRole(req);
        let allowed = ['name', 'pronouns', 'avatar', 'photoData'];
        let limits = {
            name: 100,
            pronouns: 40,
            avatar: 200,
            photoData: 56000
        };
        if (role === 'faculty') {
            allowed = ['name', 'pronouns', 'avatar', 'photoData', 'office', 'bio', 'specialties', 'education', 'motto', 'consultationStyle', 'consultationTip', 'offersGeneralConsultations'];
            limits = {
                name: 100,
                pronouns: 40,
                avatar: 200,
                photoData: 56000,
                office: 120,
                bio: 600,
                specialties: 'array',
                education: 240,
                motto: 200,
                consultationStyle: 240,
                consultationTip: 400,
                offersGeneralConsultations: 'boolean'
            };
        }
        return [validation.validateBody(allowed, ['name'], limits, validation.profileUpdateCheck(role))];
    }, async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const role = req.actor.role;
            const Model = modelForRole(role);
            const current = await db.findOne(Model, { id: req.actor.id }, 'id avatar', { lean: true });
            if (!current) {
                return res.status(404).send({ ok: false, error: 'Account not found.' });
            }

            const body = req.body || {};
            let encodedPhoto;
            let photoReference;
            let photoId;
            if (body.photoData !== undefined) {
                try {
                    encodedPhoto = await decodeProfilePhoto(body.photoData);
                    photoId = randomUUID();
                    photoReference = '/api/profile-photos/' + photoId;
                } catch (err) {
                    return res.status(400).send({ ok: false, error: 'Invalid request.', fieldErrors: { photoData: 'Choose a valid JPEG photo no larger than 256 by 256 pixels and 40 KiB.' } });
                }
            }
            const patch = {
                name: body.name.trim(),
                pronouns: trimmedString(body.pronouns)
            };

            if (encodedPhoto) {
                patch.avatar = photoReference;
                patch.photoData = encodedPhoto;
                patch.photoId = photoId;
            } else if (body.avatar !== undefined) {
                const avatarValue = trimmedString(body.avatar);
                if (avatarValue.startsWith('/avatars/') && avatarValue !== current.avatar) {
                    return res.status(400).send({
                        ok: false,
                        error: 'Invalid request.',
                        fieldErrors: { avatar: 'Choose one of the listed avatar options.' }
                    });
                }
                patch.avatar = avatarValue;
            }

            if (role === 'faculty') {
                patch.office = trimmedString(body.office, 'To be announced');
                patch.bio = trimmedString(body.bio);
                patch.education = trimmedString(body.education);
                patch.motto = trimmedString(body.motto);
                patch.consultationStyle = trimmedString(body.consultationStyle);
                patch.consultationTip = trimmedString(body.consultationTip);
                if (body.offersGeneralConsultations !== undefined) {
                    patch.offersGeneralConsultations = body.offersGeneralConsultations;
                }
                if (Array.isArray(body.specialties)) {
                    patch.specialties = body.specialties.map(function (item) { return item.trim(); }).filter(Boolean);
                }
            }

            const update = { $set: patch };
            if (body.avatar !== undefined) {
                update.$unset = { photoData: 1, photoId: 1 };
            }

            if (role === 'faculty') {
                return await serializeSlotWrite(['faculty:' + req.actor.id], async function () {
                    await db.updateOne(Model, { id: req.actor.id }, update);
                    const updated = await db.findOne(Model, { id: req.actor.id }, projections.USER_SUMMARY_PROJECTION, { lean: true });
                    return res.send({ ok: true, user: updated });
                });
            }
            await db.updateOne(Model, { id: req.actor.id }, update);
            const updated = await db.findOne(Model, { id: req.actor.id }, projections.USER_SUMMARY_PROJECTION, { lean: true });
            return res.send({ ok: true, user: updated });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to save profile details.');
        }
    }),

    /* updates the signed-in user's academic metadata and synchronized CourseSection classes */
    postUpdateAcademic: validation.withValidation(function (req) {
        const role = actorRole(req);
        let allowed = ['program', 'yearLevel', 'sectionIds'];
        let required = [];
        let limits = { program: 120, yearLevel: 40, sectionIds: 'array' };
        if (role === 'faculty') {
            allowed = ['department', 'campus', 'classes'];
            required = ['department', 'campus'];
            limits = { department: 120, campus: 20, classes: 'array' };
        }
        return [validation.validateBody(allowed, required, limits, validation.academicUpdateCheck(role))];
    }, async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const actorId = req.actor.id;
            const role = req.actor.role;
            const body = req.body || {};
            const lockKeys = ['academic:' + actorId, 'sections:' + classPolicy.CURRENT_TERM, role + ':' + actorId];
            let updateDetails = updateStudentAcademicDetails;
            if (role === 'faculty') {
                updateDetails = updateFacultyAcademicDetails;
            }

            const result = await serializeSlotWrite(lockKeys, function () {
                return saveAcademicDetails(updateDetails, actorId, body);
            });
            return res.status(result.status).send(result.body);
        } catch (err) {
            if (err.facultySectionConflict) {
                const result = academicConflictResponse(err.facultySectionConflict, 409);
                return res.status(result.status).send(result.body);
            }
            return httpErrors.respondError(res, err, 'Unable to save academic details.');
        }
    }),

    /* verifies the current password and updates the signed-in user's password hash */
    postChangePassword: validation.withValidation([
        validation.validateBody(
            ['currentPassword', 'newPassword', 'confirmPassword'],
            ['currentPassword', 'newPassword', 'confirmPassword'],
            { currentPassword: 1024, newPassword: 256, confirmPassword: 256 },
            validation.passwordChangeCheck
        )
    ], async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const body = req.body || {};
            const user = await db.findOne(User, { id: req.actor.id }, 'id +passwordHash');
            if (!user || !user.passwordHash) {
                return res.status(404).send({ ok: false, error: 'Account not found.' });
            }

            let matches = false;
            if (credentials.isPasswordWithinLimit(body.currentPassword)) {
                matches = await credentials.comparePassword(body.currentPassword, user.passwordHash);
            }

            if (!matches) {
                return res.status(400).send({
                    ok: false,
                    error: 'Current password is incorrect.',
                    fieldErrors: { currentPassword: 'Current password is incorrect.' }
                });
            }

            const nextHash = await credentials.hashPassword(body.newPassword);
            const changed = await db.updateOne(User, { _id: user._id, passwordHash: user.passwordHash }, {
                $set: { passwordHash: nextHash }
            });
            if (changed.matchedCount !== 1) {
                return res.status(409).send({ ok: false, error: 'Your password changed. Sign in again and retry.' });
            }

            try {
                await sessionAuth.startAuthenticatedSession(req, user._id, nextHash);
            } catch (err) {
                clearSessionCookie(req, res);
                return res.status(401).send({ ok: false, error: 'Password updated. Sign in with your new password.' });
            }

            return res.send({ ok: true });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to update password.');
        }
    })
};

module.exports = accountController;
