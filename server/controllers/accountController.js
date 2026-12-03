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

function modelForRole(role) {
    return role === 'faculty' ? Faculty : Student;
}

async function enrichSectionsWithFaculty(sections) {
    if (!Array.isArray(sections) || !sections.length) {
        return [];
    }
    const facultyIds = Array.from(new Set(sections.map(function (sec) { return sec.facultyId; }).filter(Boolean)));
    const facultyDocs = facultyIds.length
        ? await db.findMany(Faculty, { id: { $in: facultyIds } }, 'id name department avatar -_id', { lean: true })
        : [];
    const facultyById = {};
    facultyDocs.forEach(function (f) {
        facultyById[f.id] = f;
    });
    return sections.map(function (sec) {
        const fac = sec.facultyId ? facultyById[sec.facultyId] : null;
        return Object.assign({}, sec, {
            facultyName: fac ? fac.name : '',
            facultyDepartment: fac ? fac.department : '',
            facultyAvatar: fac ? fac.avatar : ''
        });
    });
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
                const sectionIds = Array.isArray(user.enrolledSectionIds) ? user.enrolledSectionIds : [];
                const rawSections = sectionIds.length
                    ? await db.findMany(
                        CourseSection,
                        { id: { $in: sectionIds }, term: user.enrolledTerm || classPolicy.CURRENT_TERM },
                        '-_id -__v',
                        { lean: true }
                    )
                    : [];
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
        const role = req.actor && req.actor.role === 'faculty' ? 'faculty' : 'student';
        const allowed = role === 'faculty'
            ? ['name', 'pronouns', 'avatar', 'office', 'bio', 'specialties', 'education', 'motto', 'consultationStyle', 'consultationTip', 'offersGeneralConsultations']
            : ['name', 'pronouns', 'avatar'];
        const limits = role === 'faculty'
            ? {
                name: 100,
                pronouns: 40,
                avatar: 200,
                office: 120,
                bio: 600,
                specialties: 'array',
                education: 240,
                motto: 200,
                consultationStyle: 240,
                consultationTip: 400,
                offersGeneralConsultations: 'boolean'
            }
            : { name: 100, pronouns: 40, avatar: 200 };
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
            const patch = {
                name: body.name.trim(),
                pronouns: typeof body.pronouns === 'string' ? body.pronouns.trim() : ''
            };

            if (body.avatar !== undefined) {
                const avatarValue = typeof body.avatar === 'string' ? body.avatar.trim() : '';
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
                patch.office = typeof body.office === 'string' && body.office.trim() ? body.office.trim() : 'To be announced';
                patch.bio = typeof body.bio === 'string' ? body.bio.trim() : '';
                patch.education = typeof body.education === 'string' ? body.education.trim() : '';
                patch.motto = typeof body.motto === 'string' ? body.motto.trim() : '';
                patch.consultationStyle = typeof body.consultationStyle === 'string' ? body.consultationStyle.trim() : '';
                patch.consultationTip = typeof body.consultationTip === 'string' ? body.consultationTip.trim() : '';
                if (body.offersGeneralConsultations !== undefined) patch.offersGeneralConsultations = body.offersGeneralConsultations;
                if (Array.isArray(body.specialties)) {
                    patch.specialties = body.specialties.map(function (item) { return item.trim(); }).filter(Boolean);
                }
            }

            if (role === 'faculty') {
                return await serializeSlotWrite(['faculty:' + req.actor.id], async function () {
                    await db.updateOne(Model, { id: req.actor.id }, { $set: patch });
                    const updated = await db.findOne(Model, { id: req.actor.id }, projections.USER_SUMMARY_PROJECTION, { lean: true });
                    return res.send({ ok: true, user: updated });
                });
            }
            await db.updateOne(Model, { id: req.actor.id }, { $set: patch });
            const updated = await db.findOne(Model, { id: req.actor.id }, projections.USER_SUMMARY_PROJECTION, { lean: true });
            return res.send({ ok: true, user: updated });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to save profile details.');
        }
    }),

    /* updates the signed-in user's academic metadata and synchronized CourseSection classes */
    postUpdateAcademic: validation.withValidation(function (req) {
        const role = req.actor && req.actor.role === 'faculty' ? 'faculty' : 'student';
        const allowed = role === 'faculty'
            ? ['department', 'campus', 'classes']
            : ['program', 'yearLevel', 'sectionIds'];
        const required = role === 'faculty' ? ['department', 'campus'] : [];
        const limits = role === 'faculty'
            ? { department: 120, campus: 20, classes: 'array' }
            : { program: 120, yearLevel: 40, sectionIds: 'array' };
        return [validation.validateBody(allowed, required, limits, validation.academicUpdateCheck(role))];
    }, async function (req, res) {
        res.set('Cache-Control', 'no-store');
        try {
            const actorId = req.actor.id;
            const role = req.actor.role;
            const body = req.body || {};
            const lockKeys = role === 'faculty'
                ? ['academic:' + actorId, 'sections:' + classPolicy.CURRENT_TERM, 'faculty:' + actorId]
                : ['academic:' + actorId, 'sections:' + classPolicy.CURRENT_TERM, 'student:' + actorId];

            return await serializeSlotWrite(lockKeys, async function () {
                if (role === 'student') {
                    const student = await db.findOne(Student, { id: actorId }, projections.USER_SUMMARY_PROJECTION, { lean: true });
                    if (!student) {
                        return res.status(404).send({ ok: false, error: 'Student account not found.' });
                    }
                    const syncResult = await courseSectionSync.syncStudentSelectedSections({
                        studentId: actorId,
                        term: classPolicy.CURRENT_TERM,
                        sectionIds: Array.isArray(body.sectionIds) ? body.sectionIds : [],
                        previousSectionIds: Array.isArray(student.enrolledSectionIds) ? student.enrolledSectionIds : []
                    });
                    if (!syncResult.ok) {
                        return res.status(syncResult.status || 400).send({
                            ok: false,
                            code: syncResult.code,
                            error: syncResult.error,
                            fieldErrors: syncResult.fieldErrors || {}
                        });
                    }

                    const program = typeof body.program === 'string' && body.program.trim()
                        ? body.program.trim()
                        : 'Undeclared';
                    const yearLevel = typeof body.yearLevel === 'string' ? body.yearLevel.trim() : '';

                    await db.updateOne(Student, { id: actorId }, {
                        $set: {
                            program: program,
                            yearLevel: yearLevel,
                            enrolledTerm: classPolicy.CURRENT_TERM,
                            enrolledSectionIds: syncResult.sectionIds
                        }
                    });

                    const updated = await db.findOne(Student, { id: actorId }, projections.USER_SUMMARY_PROJECTION, { lean: true });
                    const enrichedSections = await enrichSectionsWithFaculty(syncResult.enrolledSections || []);

                    return res.send({
                        ok: true,
                        user: updated,
                        courseSections: enrichedSections,
                        warnings: syncResult.warnings
                    });
                }

                const faculty = await db.findOne(Faculty, { id: actorId }, projections.USER_SUMMARY_PROJECTION, { lean: true });
                if (!faculty) {
                    return res.status(404).send({ ok: false, error: 'Faculty account not found.' });
                }

                const syncResult = await courseSectionSync.syncFacultyClasses({
                    facultyId: actorId,
                    term: classPolicy.CURRENT_TERM,
                    classes: Array.isArray(body.classes) ? body.classes : []
                });
                if (!syncResult.ok) {
                    return res.status(syncResult.status || 409).send({
                        ok: false,
                        error: syncResult.error,
                        fieldErrors: syncResult.fieldErrors || {}
                    });
                }

                await db.updateOne(Faculty, { id: actorId }, {
                    $set: {
                        department: body.department.trim(),
                        campus: body.campus.trim()
                    }
                });

                const updated = await db.findOne(Faculty, { id: actorId }, projections.USER_SUMMARY_PROJECTION, { lean: true });
                const sections = await db.findMany(
                    CourseSection,
                    { facultyId: actorId, term: classPolicy.CURRENT_TERM },
                    '-_id -__v',
                    { lean: true }
                );

                return res.send({
                    ok: true,
                    user: updated,
                    courseSections: sections
                });
            });
        } catch (err) {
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

            const matches = credentials.isPasswordWithinLimit(body.currentPassword)
                ? await credentials.comparePassword(body.currentPassword, user.passwordHash)
                : false;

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
