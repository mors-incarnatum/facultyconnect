/* import module `express` */
const express = require('express');

/* import module `controller` from `../controllers/controller.js` */
const controller = require('../controllers/controller.js');

/* import module `signupController` from `../controllers/signupController.js` */
const signupController = require('../controllers/signupController.js');

/* import module `profileController` from `../controllers/profileController.js` */
const profileController = require('../controllers/profileController.js');

/* import module `studentController` from `../controllers/studentController.js` */
const studentController = require('../controllers/studentController.js');

/* import module `facultyController` from `../controllers/facultyController.js` */
const facultyController = require('../controllers/facultyController.js');

/* import module `accountController` from `../controllers/accountController.js` */
const accountController = require('../controllers/accountController.js');

/* import session authentication middleware */
const auth = require('../middleware/sessionAuth.js');

const app = express();

/* Serve the public site favicon. */
app.get('/favicon.ico', controller.getFavicon);
/* Load a managed JPEG photo; faculty photos are public and student photos require their owner or a faculty member with a linked consultation. */
app.get('/profile-photos/:id', function (req, res, next) {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
}, auth.optionalAuth, profileController.getProfilePhoto);

/* Restore session state when available. */
app.get('/session',
    controller.getSession);

/* Authenticate a user and start a session. */
app.post('/login',
    controller.postLogin);
/* Register a student or faculty account. */
app.post('/register',
    signupController.postRegister);
/* Check whether an email address is available during registration. */
app.get('/getCheckEmail',
    signupController.getCheckEmail);

/* Return the authenticated user's account details. */
app.get('/users/:id',
    auth.requireAuth(),
    controller.getUserById);
/* Load the signed-in user's full profile and linked class sections. */
app.get('/account/profile',
    auth.requireAuth(),
    accountController.getProfile);
/* Update the signed-in user's personal or directory profile details. */
app.post('/account/profile',
    auth.requireAuth(),
    accountController.postUpdateProfile);
/* Update the signed-in user's academic details and class schedule. */
app.post('/account/academic',
    auth.requireAuth(),
    accountController.postUpdateAcademic);
/* Change the signed-in user's password after verifying the current password. */
app.post('/account/password',
    auth.requireAuth(),
    accountController.postChangePassword);
/* End the current session. */
app.post('/logout',
    controller.postLogout);

/* Search the public faculty directory. */
app.get('/faculty',
    profileController.getFacultySearch);
/* List published course sections for the current term. */
app.get('/course-sections',
    profileController.getCourseSections);
/* Load the authenticated faculty member's workspace data. */
app.get('/faculty/workspace',
    auth.requireAuth('faculty'),
    facultyController.getFacultyWorkspace);
/* List consultations assigned to the authenticated faculty member. */
app.get('/faculty/consultations',
    auth.requireAuth('faculty'),
    facultyController.getFacultyConsultations);
/* Load details for one faculty consultation. */
app.get('/faculty/consultations/:id',
    auth.requireAuth('faculty'),
    facultyController.getConsultationDetails);
/* Update a consultation's status. */
app.post('/faculty/consultations/:id/status',
    auth.requireAuth('faculty'),
    facultyController.postUpdateConsultationStatus);
/* Load the authenticated faculty member's schedule and availability. */
app.get('/faculty/availability',
    auth.requireAuth('faculty'),
    facultyController.getFacultyAvailability);
/* Create a faculty consultation slot. */
app.post('/faculty/slots',
    auth.requireAuth('faculty'),
    facultyController.postSaveSlot);
/* Update an existing faculty consultation slot. */
app.post('/faculty/slots/:id',
    auth.requireAuth('faculty'),
    facultyController.postSaveSlot);
/* Remove a faculty consultation slot. */
app.post('/faculty/slots/:id/remove',
    auth.requireAuth('faculty'),
    facultyController.postRemoveSlot);
/* Publish the authenticated faculty member's weekly schedule. */
app.post('/faculty/schedule',
    auth.requireAuth('faculty'),
    facultyController.postSaveSchedule);
/* Load a faculty member's public profile. */
app.get('/faculty/:id',
    profileController.getFacultyProfile);

/* Load the authenticated student's workspace data. */
app.get('/student/workspace',
    auth.requireAuth('student'),
    studentController.getStudentWorkspace);
/* List the authenticated student's appointments. */
app.get('/student/appointments',
    auth.requireAuth('student'),
    studentController.getStudentAppointments);
/* List the authenticated student's courses. */
app.get('/student/courses',
    auth.requireAuth('student'),
    studentController.getStudentCourses);
/* Check whether a consultation slot is still available to book. */
app.get('/getCheckSlot',
    auth.requireAuth('student'),
    studentController.getCheckSlot);
/* Request a consultation appointment. */
app.post('/appointments',
    auth.requireAuth('student'),
    studentController.postCreateAppointment);
/* Edit the topic on a consultation request. */
app.post('/appointments/:id/topic',
    auth.requireAuth('student'),
    studentController.postUpdateTopic);
/* Remove the topic from a consultation request. */
app.post('/appointments/:id/delete-topic',
    auth.requireAuth('student'),
    studentController.postDeleteTopic);
/* Cancel a consultation appointment. */
app.post('/appointments/:id/cancel',
    auth.requireAuth('student'),
    studentController.postCancelAppointment);

/*
    exports the object `app` (defined above)
    when another script imports from this file
*/
module.exports = app;
