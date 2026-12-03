// import module `database` from `../config/db.js`
const db = require('../config/db.js');

// import Faculty, CourseSection, and Slot Mongoose models from `../models/`
const Faculty = require('../models/FacultyModel.js');

const CourseSection = require('../models/CourseSectionModel.js');

const Slot = require('../models/SlotModel.js');
const projections = require('../utils/projections.js');
const { findAppointments } = require('../services/appointmentService.js');
const presentation = require('../utils/presentation.js');
const enrollment = require('../utils/enrollment.js');
const classPolicy = require('../../shared/classSchedulePolicy.mjs');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');

// summary vs. detail projections for faculty listings and full profile views
const FACULTY_SUMMARY_PROJECTION = projections.PUBLIC_FACULTY_PROJECTION;
const FACULTY_DETAIL_PROJECTION = projections.FACULTY_DETAIL_PROJECTION;

function publicSlot(slot) {
    return {
        id: slot.id,
        facultyId: slot.facultyId,
        date: slot.date,
        start: slot.start,
        end: slot.end,
        mode: slot.mode,
        // Online location contains a join secret; only an authorized appointment view may return it.
        location: slot.mode === 'in-person' ? slot.location : '',
        campus: slot.campus || ''
    };
}

/*
    defines an object which contains functions executed as callback
    of each route for faculty directory search and individual profile lookup
*/
const profileController = {

    /*
        executed when client requests `GET /api/faculty`
        searches the full faculty directory by optional text and department filters
    */
    getFacultySearch: validation.withValidation([
        validation.validateQuery(['q', 'dept'], [], { q: 100, dept: 120 })
    ], async function (req, res) {
        try {
            var q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
            var dept = typeof req.query.dept === 'string' ? req.query.dept.trim() : '';
            var query = dept ? { department: dept } : {};

            var allSections = await db.findMany(CourseSection, { term: classPolicy.CURRENT_TERM }, '-_id -__v', { lean: true });

            // fetch matching faculty summaries and attach derived courses/subjects from CourseSection
            var facultyDocs = await db.findMany(Faculty, query, FACULTY_SUMMARY_PROJECTION, { lean: true });
            var facultyList = enrollment.attachFacultyTeachingFields(facultyDocs, allSections, classPolicy.CURRENT_TERM);

            // filter in memory across name, department, derived subjects/courses, and specialties
            var results = facultyList.filter(function (f) {
                if (!q) {
                    return true;
                }
                var haystack = [f.name, f.department]
                    .concat(f.subjects || [])
                    .concat(f.courses || [])
                    .concat(f.specialties || [])
                    .join(' ')
                    .toLowerCase();
                return haystack.indexOf(q) !== -1;
            });

            return res.send(results);
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to search faculty records.');
        }
    }),

    /*
        executed when client requests `GET /api/faculty/:id`
        retrieves a faculty member's profile, time slots, open availability, and occupied slot summaries
    */
    getFacultyProfile: validation.withValidation([
        validation.validateIdParam,
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            // query faculty member by URL parameter id with full detail projection
            var query = { id: req.params.id };

            var result = await db.findOne(Faculty, query, FACULTY_DETAIL_PROJECTION, { lean: true });

            if (result != null) {
                // load faculty member's slots and taught course sections in parallel
                var related = await Promise.all([
                    db.findMany(Slot, { facultyId: req.params.id }, '-_id -__v'),
                    db.findMany(CourseSection, { facultyId: req.params.id, term: classPolicy.CURRENT_TERM }, 'facultyId courseCode courseName term -_id', { lean: true })
                ]);
                var slots = related[0];
                var sections = related[1];
                var enrichedFaculty = enrollment.attachFacultyTeachingFields([result], sections, classPolicy.CURRENT_TERM)[0];
                var slotIds = slots.map(function (slot) { return slot.id; });
                var appointments = await findAppointments({ slotId: { $in: slotIds } }, null, slots);
                var occupiedSlots = appointments.filter(function (appointment) {
                    return appointment.status === 'pending' || appointment.status === 'confirmed';
                }).map(function (appointment) {
                    return { slotId: appointment.slotId, occupied: true };
                });
                var now = new Date();
                // compute currently requestable slots that do not have an active holder
                var availableSlots = slots.filter(function (slot) {
                    return presentation.isRequestOpen(slot, now) && !presentation.hasActiveHolder(appointments, slot, now);
                });
                const publicSlots = slots.map(publicSlot);
                const publicAvailableSlots = availableSlots.map(publicSlot);
                return res.send({
                    ok: true,
                    faculty: enrichedFaculty,
                    slots: publicSlots,
                    availableSlots: publicAvailableSlots,
                    occupiedSlots: occupiedSlots
                });
            }

            // return 404 when no faculty record matches the requested id
            return res.status(404).send({
                ok: false,
                error: 'Faculty member not found.'
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load faculty profile.');
        }
    }),

    /*
        executed when client requests `GET /api/course-sections`
        lists published course sections for the current term with public faculty summary
    */
    getCourseSections: validation.withValidation([
        validation.validateQuery([], [], {})
    ], async function (req, res) {
        try {
            var sections = await db.findMany(
                CourseSection,
                { term: classPolicy.CURRENT_TERM, facultyId: { $ne: '' } },
                '-_id -__v',
                { lean: true }
            );
            var facultyIds = Array.from(new Set(sections.map(function (sec) { return sec.facultyId; }).filter(Boolean)));
            var facultyDocs = facultyIds.length
                ? await db.findMany(Faculty, { id: { $in: facultyIds } }, 'id name department avatar -_id', { lean: true })
                : [];
            var facultyById = {};
            facultyDocs.forEach(function (f) {
                facultyById[f.id] = f;
            });

            var courseSections = sections.slice().sort(function (a, b) {
                var codeCmp = String(a.courseCode || '').localeCompare(String(b.courseCode || ''));
                if (codeCmp !== 0) {
                    return codeCmp;
                }
                return String(a.section || '').localeCompare(String(b.section || ''));
            }).map(function (sec) {
                var fac = facultyById[sec.facultyId] || null;
                return Object.assign({}, sec, {
                    facultyName: fac ? fac.name : '',
                    facultyDepartment: fac ? fac.department : '',
                    facultyAvatar: fac ? fac.avatar : ''
                });
            });

            return res.send({
                ok: true,
                term: classPolicy.CURRENT_TERM,
                courseSections: courseSections
            });
        } catch (err) {
            return httpErrors.respondError(res, err, 'Unable to load course sections.');
        }
    })

};

/*
    exports the object `profileController` (defined above)
    when another script imports from this file
*/
module.exports = profileController;
