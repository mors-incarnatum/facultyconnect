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

/* import session authentication and rate-limit middleware */
const auth = require('../models/sessionAuth.js');
const rateLimit = require('../utils/rateLimit.js');

const app = express();

/* Serve the public site favicon. */
app.get('/favicon.ico', controller.getFavicon);

/* Restore session state and its request-verification token when available. */
app.get('/session',
    controller.getSession);

/* Authenticate a user and start a session. */
app.post('/login',
    auth.requireTrustedJsonOrigin,
    rateLimit.createRateLimiter('login'),
    controller.postLogin);
/* Register a student or faculty account. */
app.post('/register',
    auth.requireTrustedJsonOrigin,
    rateLimit.createRateLimiter('register'),
    signupController.postRegister);
/* Check whether an email address is available during registration. */
app.get('/getCheckEmail',
    rateLimit.createRateLimiter('emailAvailability'),
    signupController.getCheckEmail);

/* Return the authenticated user's account details. */
app.get('/users/:id',
    auth.requireAuth(),
    controller.getUserById);
/* End the current session. */
app.post('/logout',
    auth.requireTrustedJsonOrigin,
    rateLimit.createRateLimiter('login'),
    controller.postLogout);

/* Search the faculty directory with optional session context. */
app.get('/faculty',
    auth.optionalAuth,
    profileController.getFacultySearch);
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
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    facultyController.postUpdateConsultationStatus);
/* Load the authenticated faculty member's schedule and availability. */
app.get('/faculty/availability',
    auth.requireAuth('faculty'),
    facultyController.getFacultyAvailability);
/* Create a faculty consultation slot. */
app.post('/faculty/slots',
    auth.requireAuth('faculty'),
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    facultyController.postSaveSlot);
/* Update an existing faculty consultation slot. */
app.post('/faculty/slots/:id',
    auth.requireAuth('faculty'),
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    facultyController.postSaveSlot);
/* Remove a faculty consultation slot. */
app.post('/faculty/slots/:id/remove',
    auth.requireAuth('faculty'),
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    facultyController.postRemoveSlot);
/* Publish the authenticated faculty member's weekly schedule. */
app.post('/faculty/schedule',
    auth.requireAuth('faculty'),
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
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
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    studentController.postCreateAppointment);
/* Edit the topic on a consultation request. */
app.post('/appointments/:id/topic',
    auth.requireAuth('student'),
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    studentController.postUpdateTopic);
/* Remove the topic from a consultation request. */
app.post('/appointments/:id/delete-topic',
    auth.requireAuth('student'),
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    studentController.postDeleteTopic);
/* Cancel a consultation appointment. */
app.post('/appointments/:id/cancel',
    auth.requireAuth('student'),
    auth.requireTrustedJsonOrigin,
    auth.requireCsrf,
    studentController.postCancelAppointment);

/*
    exports the object `app` (defined above)
    when another script imports from this file
*/
module.exports = app;
