// import module `express`
const express = require('express');

// import module `controller` from `../controllers/controller.js`
const controller = require('../controllers/controller.js');

// import module `signupController` from `../controllers/signupController.js`
const signupController = require('../controllers/signupController.js');

// import module `profileController` from `../controllers/profileController.js`
const profileController = require('../controllers/profileController.js');

// import module `studentController` from `../controllers/studentController.js`
const studentController = require('../controllers/studentController.js');

// import module `facultyController` from `../controllers/facultyController.js`
const facultyController = require('../controllers/facultyController.js');

const app = express();

/* execute function getFavicon() as defined in object controller in ../controllers/controller.js */
app.get('/favicon.ico', controller.getFavicon);

/* execute function getUserById() as defined in object controller in ../controllers/controller.js */
app.get('/users/:id', controller.getUserById);

/* execute function postLogin() as defined in object controller in ../controllers/controller.js */
app.post('/login', controller.postLogin);

/* execute function postRegister() as defined in object signupController in ../controllers/signupController.js */
app.post('/register', signupController.postRegister);

/* execute function getCheckEmail() as defined in object signupController in ../controllers/signupController.js */
app.get('/getCheckEmail', signupController.getCheckEmail);

/* execute function getFacultySearch() as defined in object profileController in ../controllers/profileController.js */
app.get('/faculty', profileController.getFacultySearch);

/* execute function getFacultyWorkspace() as defined in object facultyController in ../controllers/facultyController.js */
app.get('/faculty/workspace', facultyController.getFacultyWorkspace);

/* execute function getFacultyConsultations() as defined in object facultyController in ../controllers/facultyController.js */
app.get('/faculty/consultations', facultyController.getFacultyConsultations);

/* execute function getConsultationDetails() as defined in object facultyController in ../controllers/facultyController.js */
app.get('/faculty/consultations/:id', facultyController.getConsultationDetails);

/* execute function postUpdateConsultationStatus() as defined in object facultyController in ../controllers/facultyController.js */
app.post('/faculty/consultations/:id/status', facultyController.postUpdateConsultationStatus);

/* execute function getFacultyAvailability() as defined in object facultyController in ../controllers/facultyController.js */
app.get('/faculty/availability', facultyController.getFacultyAvailability);

/* execute function postSaveSlot() as defined in object facultyController in ../controllers/facultyController.js */
app.post('/faculty/slots', facultyController.postSaveSlot);

/* execute function postSaveSlot() as defined in object facultyController in ../controllers/facultyController.js */
app.post('/faculty/slots/:id', facultyController.postSaveSlot);

/* execute function postRemoveSlot() as defined in object facultyController in ../controllers/facultyController.js */
app.post('/faculty/slots/:id/remove', facultyController.postRemoveSlot);

/* execute function postSaveSchedule() as defined in object facultyController in ../controllers/facultyController.js */
app.post('/faculty/schedule', facultyController.postSaveSchedule);

/* execute function getFacultyProfile() as defined in object profileController in ../controllers/profileController.js */
app.get('/faculty/:id', profileController.getFacultyProfile);

/* execute function getStudentWorkspace() as defined in object studentController in ../controllers/studentController.js */
app.get('/student/workspace', studentController.getStudentWorkspace);

/* execute function getStudentAppointments() as defined in object studentController in ../controllers/studentController.js */
app.get('/student/appointments', studentController.getStudentAppointments);

/* execute function getStudentCourses() as defined in object studentController in ../controllers/studentController.js */
app.get('/student/courses', studentController.getStudentCourses);

/* execute function postSaveStudentCourses() as defined in object studentController in ../controllers/studentController.js */
app.post('/student/courses', studentController.postSaveStudentCourses);

/* execute function getCheckSlot() as defined in object studentController in ../controllers/studentController.js */
app.get('/getCheckSlot', studentController.getCheckSlot);

/* execute function postCreateAppointment() as defined in object studentController in ../controllers/studentController.js */
app.post('/appointments', studentController.postCreateAppointment);

/* execute function postUpdateTopic() as defined in object studentController in ../controllers/studentController.js */
app.post('/appointments/:id/topic', studentController.postUpdateTopic);

/* execute function postDeleteTopic() as defined in object studentController in ../controllers/studentController.js */
app.post('/appointments/:id/delete-topic', studentController.postDeleteTopic);

/* execute function postCancelAppointment() as defined in object studentController in ../controllers/studentController.js */
app.post('/appointments/:id/cancel', studentController.postCancelAppointment);

/*
    exports the object `app` (defined above)
    when another script exports from this file
*/
module.exports = app;
