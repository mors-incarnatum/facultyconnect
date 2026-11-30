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

// summary vs. detail projections for faculty listings and full profile views
const FACULTY_SUMMARY_PROJECTION = constants.USER_SUMMARY_PROJECTION;
const FACULTY_DETAIL_PROJECTION = constants.FACULTY_DETAIL_PROJECTION;

/*
    defines an object which contains functions executed as callback
    of each route for faculty directory search and individual profile lookup
*/
const profileController = {

    /*
        executed when client requests `GET /api/faculty`
        searches faculty members by optional `req.query.q`, `req.query.dept`, and `req.query.studentId`
        when `studentId` is supplied, restricts results to faculty handling the student's enrolled term sections
    */
    getFacultySearch: async function (req, res) {
        try {
            // extract optional search keyword, department filter, and studentId from req.query
            var q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
            var dept = typeof req.query.dept === 'string' ? req.query.dept.trim() : '';
            var studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
            var query = dept ? { department: dept } : {};

            var allSections = await db.findMany(CourseSection, {}, '-__v', { lean: true });

            if (studentId) {
                var student = await db.findOne(Student, { id: studentId }, FACULTY_SUMMARY_PROJECTION, { lean: true });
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
            console.error('Error searching faculty records:', err);
            return res.status(500).send([]);
        }
    },

    /*
        executed when client requests `GET /api/faculty/:id`
        retrieves a single faculty member's full profile, slots, open availability, and appointments
    */
    getFacultyProfile: async function (req, res) {
        try {
            // query faculty member by URL parameter id with full detail projection
            var query = { id: req.params.id };

            var result = await db.findOne(Faculty, query, FACULTY_DETAIL_PROJECTION, { lean: true });

            if (result != null) {
                // load faculty member's slots and taught course sections in parallel
                var related = await Promise.all([
                    db.findMany(Slot, { facultyId: req.params.id }, '-__v'),
                    db.findMany(CourseSection, { facultyId: req.params.id }, 'facultyId courseCode courseName', { lean: true })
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
                return res.send({
                    ok: true,
                    faculty: enrichedFaculty,
                    slots: slots,
                    availableSlots: availableSlots,
                    occupiedSlots: occupiedSlots
                });
            }

            // return 404 when no faculty record matches the requested id
            return res.status(404).send({
                ok: false,
                error: 'Faculty member not found.'
            });
        } catch (err) {
            console.error('Error retrieving faculty profile:', err);
            return res.status(500).send({
                ok: false,
                error: 'Unable to load faculty profile.'
            });
        }
    }

};

/*
    exports the object `profileController` (defined above)
    when another script exports from this file
*/
module.exports = profileController;
