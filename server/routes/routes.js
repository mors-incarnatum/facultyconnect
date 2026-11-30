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

/*
    execute function getFavicon()
    defined in object `controller` in `../controllers/controller.js`
    when a client sends an HTTP GET request for `/favicon.ico`
*/
app.get('/favicon.ico', controller.getFavicon);

/*
    execute optional authentication middleware
    then execute function getSession()
    defined in object `controller` in `../controllers/controller.js`
    when a client sends an HTTP GET request for `/session`
*/
app.get('/session',
    controller.getSession);

/*
    execute trusted-origin and rate-limit middleware
    then execute function postLogin()
    defined in object `controller` in `../controllers/controller.js`
    when a client sends an HTTP POST request for `/login`
*/
app.post('/login',
    auth.requireTrustedJsonOrigin,
    rateLimit.createRateLimiter('login'),
    controller.postLogin);
/*
    execute trusted-origin and rate-limit middleware
    then execute function postRegister()
    defined in object `signupController` in `../controllers/signupController.js`
    when a client sends an HTTP POST request for `/register`
*/
app.post('/register',
    auth.requireTrustedJsonOrigin,
    rateLimit.createRateLimiter('register'),
    signupController.postRegister);
/*
    execute rate-limit middleware
    then execute function getCheckEmail()
    defined in object `signupController` in `../controllers/signupController.js`
    when a client sends an HTTP GET request for `/getCheckEmail`
*/
app.get('/getCheckEmail',
    rateLimit.createRateLimiter('emailAvailability'),
    signupController.getCheckEmail);

/*
    execute authentication middleware
    then execute function getUserById()
    defined in object `controller` in `../controllers/controller.js`
    when a client sends an HTTP GET request for `/users/:id`
    where `id` is a parameter
*/
app.get('/users/:id',
    auth.requireAuth(),
    controller.getUserById);
/*
    execute trusted-origin middleware
    then execute function postLogout()
    defined in object `controller` in `../controllers/controller.js`
    when a client sends an HTTP POST request for `/logout`
*/
app.post('/logout',
    auth.requireTrustedJsonOrigin,
    controller.postLogout);

/*
    execute optional authentication middleware
    then execute function getFacultySearch()
    defined in object `profileController` in `../controllers/profileController.js`
    when a client sends an HTTP GET request for `/faculty`
*/
app.get('/faculty',
    auth.optionalAuth,
    profileController.getFacultySearch);
/*
    execute faculty authentication middleware
    then execute function getFacultyWorkspace()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP GET request for `/faculty/workspace`
*/
app.get('/faculty/workspace',
    auth.requireAuth('faculty'),
    facultyController.getFacultyWorkspace);
/*
    execute faculty authentication middleware
    then execute function getFacultyConsultations()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP GET request for `/faculty/consultations`
*/
app.get('/faculty/consultations',
    auth.requireAuth('faculty'),
    facultyController.getFacultyConsultations);
/*
    execute faculty authentication middleware
    then execute function getConsultationDetails()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP GET request for `/faculty/consultations/:id`
    where `id` is a parameter
*/
app.get('/faculty/consultations/:id',
    auth.requireAuth('faculty'),
    facultyController.getConsultationDetails);
/*
    execute faculty authentication and CSRF middleware
    then execute function postUpdateConsultationStatus()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP POST request for `/faculty/consultations/:id/status`
    where `id` is a parameter
*/
app.post('/faculty/consultations/:id/status',
    auth.requireAuth('faculty'),
    auth.requireCsrf,
    facultyController.postUpdateConsultationStatus);
/*
    execute faculty authentication middleware
    then execute function getFacultyAvailability()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP GET request for `/faculty/availability`
*/
app.get('/faculty/availability',
    auth.requireAuth('faculty'),
    facultyController.getFacultyAvailability);
/*
    execute faculty authentication and CSRF middleware
    then execute function postSaveSlot()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP POST request for `/faculty/slots`
*/
app.post('/faculty/slots',
    auth.requireAuth('faculty'),
    auth.requireCsrf,
    facultyController.postSaveSlot);
/*
    execute faculty authentication and CSRF middleware
    then execute function postSaveSlot()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP POST request for `/faculty/slots/:id`
    where `id` is a parameter
*/
app.post('/faculty/slots/:id',
    auth.requireAuth('faculty'),
    auth.requireCsrf,
    facultyController.postSaveSlot);
/*
    execute faculty authentication and CSRF middleware
    then execute function postRemoveSlot()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP POST request for `/faculty/slots/:id/remove`
    where `id` is a parameter
*/
app.post('/faculty/slots/:id/remove',
    auth.requireAuth('faculty'),
    auth.requireCsrf,
    facultyController.postRemoveSlot);
/*
    execute faculty authentication and CSRF middleware
    then execute function postSaveSchedule()
    defined in object `facultyController` in `../controllers/facultyController.js`
    when a client sends an HTTP POST request for `/faculty/schedule`
*/
app.post('/faculty/schedule',
    auth.requireAuth('faculty'),
    auth.requireCsrf,
    facultyController.postSaveSchedule);
/*
    execute the controller callback
    then execute function getFacultyProfile()
    defined in object `profileController` in `../controllers/profileController.js`
    when a client sends an HTTP GET request for `/faculty/:id`
    where `id` is a parameter
*/
app.get('/faculty/:id',
    profileController.getFacultyProfile);

/*
    execute student authentication middleware
    then execute function getStudentWorkspace()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP GET request for `/student/workspace`
*/
app.get('/student/workspace',
    auth.requireAuth('student'),
    studentController.getStudentWorkspace);
/*
    execute student authentication middleware
    then execute function getStudentAppointments()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP GET request for `/student/appointments`
*/
app.get('/student/appointments',
    auth.requireAuth('student'),
    studentController.getStudentAppointments);
/*
    execute student authentication middleware
    then execute function getStudentCourses()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP GET request for `/student/courses`
*/
app.get('/student/courses',
    auth.requireAuth('student'),
    studentController.getStudentCourses);
/*
    execute student authentication middleware
    then execute function getCheckSlot()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP GET request for `/getCheckSlot`
*/
app.get('/getCheckSlot',
    auth.requireAuth('student'),
    studentController.getCheckSlot);
/*
    execute student authentication and CSRF middleware
    then execute function postCreateAppointment()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP POST request for `/appointments`
*/
app.post('/appointments',
    auth.requireAuth('student'),
    auth.requireCsrf,
    studentController.postCreateAppointment);
/*
    execute student authentication and CSRF middleware
    then execute function postUpdateTopic()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP POST request for `/appointments/:id/topic`
    where `id` is a parameter
*/
app.post('/appointments/:id/topic',
    auth.requireAuth('student'),
    auth.requireCsrf,
    studentController.postUpdateTopic);
/*
    execute student authentication and CSRF middleware
    then execute function postDeleteTopic()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP POST request for `/appointments/:id/delete-topic`
    where `id` is a parameter
*/
app.post('/appointments/:id/delete-topic',
    auth.requireAuth('student'),
    auth.requireCsrf,
    studentController.postDeleteTopic);
/*
    execute student authentication and CSRF middleware
    then execute function postCancelAppointment()
    defined in object `studentController` in `../controllers/studentController.js`
    when a client sends an HTTP POST request for `/appointments/:id/cancel`
    where `id` is a parameter
*/
app.post('/appointments/:id/cancel',
    auth.requireAuth('student'),
    auth.requireCsrf,
    studentController.postCancelAppointment);

/*
    exports the object `app` (defined above)
    when another script exports from this file
*/
module.exports = app;
