// import module `database` from `../models/db.js`
const db = require('../models/db.js');

// import Faculty, Student, CourseSection, and Slot Mongoose models from `../models/`
const Faculty = require('../models/FacultyModel.js');

const Student = require('../models/StudentModel.js');

const CourseSection = require('../models/CourseSectionModel.js');

const Slot = require('../models/SlotModel.js');
const constants = require('../models/constants.js');
const { findAppointments } = require('../models/appointmentExpiry.js');
const presentation = require('../utils/presentation.js');
const enrollment = require('../utils/enrollment.js');
const httpErrors = require('../utils/httpErrors.js');
const validation = require('../utils/requestValidation.js');

// summary vs. detail projections for faculty listings and full profile views
const FACULTY_SUMMARY_PROJECTION = constants.PUBLIC_FACULTY_PROJECTION;
const FACULTY_DETAIL_PROJECTION = constants.FACULTY_DETAIL_PROJECTION;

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
        searches by optional text and department filters, with enrollment personalization from the current student session
    */
    getFacultySearch: validation.withValidation([
        validation.validateQuery(['q', 'dept'], [], { q: 100, dept: 120 })
    ], async function (req, res) {
        try {
            // Read optional filters from the query string and derive student identity from the signed-in actor.
            var q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
            var dept = typeof req.query.dept === 'string' ? req.query.dept.trim() : '';
            var studentId = req.actor && req.actor.role === 'student' ? req.actor.id : '';
            var query = dept ? { department: dept } : {};

            var allSections = await db.findMany(CourseSection, {}, '-_id -__v', { lean: true });

            if (studentId) {
                var student = await db.findOne(Student, { id: studentId }, 'id enrolledTerm enrolledSectionIds -_id', { lean: true });
                if (student != null) {
                    var enrolled = enrollment.getEnrolledSections(student, allSections);
                    var allowedFacultyIds = enrollment.getAllowedFacultyIds(enrolled);
                    if (!allowedFacultyIds.length) {
                        return res.send([]);
                    }
                    query.id = { $in: allowedFacultyIds };
                }
            }

            // fetch matching faculty summaries and attach derived courses/subjects from CourseSection
            var facultyDocs = await db.findMany(Faculty, query, FACULTY_SUMMARY_PROJECTION, { lean: true });
            var facultyList = enrollment.attachFacultyTeachingFields(facultyDocs, allSections);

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
                    db.findMany(CourseSection, { facultyId: req.params.id }, 'facultyId courseCode courseName -_id', { lean: true })
                ]);
                var slots = related[0];
                var sections = related[1];
                var enrichedFaculty = enrollment.attachFacultyTeachingFields([result], sections)[0];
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
    })

};

/*
    exports the object `profileController` (defined above)
    when another script imports from this file
*/
module.exports = profileController;
