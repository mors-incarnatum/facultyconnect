const primitives = require('./validators/primitives.js');
const schedule = require('./validators/schedule.js');
const account = require('./validators/account.js');
const appointment = require('./validators/appointment.js');

module.exports = {
    validateQuery: primitives.validateQuery,
    validateBody: primitives.validateBody,
    validateIdParam: primitives.validateIdParam,
    withValidation: primitives.withValidation,
    checkEmail: primitives.checkEmail,
    emailCheck: account.emailCheck,
    loginCheck: account.loginCheck,
    registrationCheck: account.registrationCheck,
    profileUpdateCheck: account.profileUpdateCheck,
    academicUpdateCheck: account.academicUpdateCheck,
    passwordChangeCheck: account.passwordChangeCheck,
    slotCheck: schedule.slotCheck,
    statusCheck: appointment.statusCheck,
    statusQueryCheck: appointment.statusQueryCheck,
    termQueryCheck: appointment.termQueryCheck,
    slotIdQueryCheck: appointment.slotIdQueryCheck,
    appointmentCreateCheck: appointment.appointmentCreateCheck,
    topicUpdateCheck: appointment.topicUpdateCheck,
    scheduleBodyCheck: schedule.scheduleBodyCheck
};
