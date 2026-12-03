import { AUTO_DECLINE_HOURS, CAMPUS_OPTIONS, isRequestOpen } from '../../utils/presentation.js';
import { minutesBetween } from '../../utils/format.js';
import { slotTime } from '../../utils/clock.js';
import { isCalendarDate, slotSameDayError, validateText } from '../../utils/validation.js';
import { isValidTime } from '../../../../shared/schedulePolicy.mjs';

function shouldReportPastStartTime({ errors, form, today, now, fromModal }) {
    if (errors.date) {
        return false;
    }
    if (fromModal) {
        return false;
    }
    if (form.date !== today) {
        return false;
    }
    if (!(now instanceof Date)) {
        return false;
    }
    return slotTime(form) <= now.getTime();
}

function shouldReportCutoff({ errors, form, now, isNew }) {
    if (!isNew) {
        return false;
    }
    if (errors.date) {
        return false;
    }
    if (!TIME_PATTERN.test(form.start || '')) {
        return false;
    }
    if (!(now instanceof Date)) {
        return false;
    }
    return !isRequestOpen(form, now);
}

function validateDate({ errors, form, today, now, isNew, fromModal }) {
    if (!isCalendarDate(form.date)) {
        if (fromModal) {
            errors.date = 'Enter a valid calendar date.';
        } else {
            errors.date = 'Enter a valid date.';
        }
    } else if (form.date < today) {
        errors.date = 'Choose today or a future date.';
    }
    if (shouldReportPastStartTime({ errors, form, today, now, fromModal })) {
        errors.start = 'Choose a start time in the future.';
    }
    if (shouldReportCutoff({ errors, form, now, isNew })) {
        errors.start = `Choose a time more than ${AUTO_DECLINE_HOURS} hours away.`;
    }
}

function validateDuration(errors, form) {
    const duration = minutesBetween(form.start, form.end);
    if (duration <= 0) {
        errors.end = 'End time must be after start time on the same day.';
    } else if (duration !== 30) {
        errors.end = 'Each consultation slot must be 30 minutes.';
    }
}

function validateTime(errors, form) {
    if (!isValidTime(form.start)) {
        errors.start = 'Enter a valid start time.';
    }
    if (!isValidTime(form.end)) {
        errors.end = 'Enter a valid end time.';
    }
    const sameDayError = slotSameDayError(form.start);
    if (sameDayError) {
        errors.end = sameDayError;
    }
    if (!errors.start && !errors.end) {
        validateDuration(errors, form);
    }
}

function validateMeetingDetails(errors, form) {
    const locationError = validateText(form.location, { required: true, max: 120 });
    if (locationError) {
        if (locationError === 'This field is required.') {
            errors.location = 'Enter a location or meeting details.';
        } else {
            errors.location = locationError;
        }
    }
    if (!['in-person', 'online'].includes(form.mode)) errors.mode = 'Choose a valid consultation mode.';
    if (requiresCampus(form.mode) && !CAMPUS_OPTIONS.includes(form.campus || 'Manila')) errors.campus = 'Choose a valid campus.';
}

function requiresCampus(mode) {
    return mode !== 'online';
}

export function validateSlotForm(form, { today, now, isNew, fromModal = false }) {
    const errors = {};
    validateDate({ errors, form, today, now, isNew, fromModal });
    validateTime(errors, form);
    validateMeetingDetails(errors, form);
    return errors;
}

export function inferSlotErrorField(message) {
    if (/date/i.test(message)) return 'date';
    if (/location/i.test(message)) return 'location';
    if (/start/i.test(message)) return 'start';
    if (/end|duration|30.?minute/i.test(message)) return 'end';
    if (/campus/i.test(message)) return 'campus';
    if (/mode|online|in-person/i.test(message)) return 'mode';
    return '';
}

export function clearRelatedSlotErrors(errors, name) {
    const next = Object.assign({}, errors);
    delete next[name];
    if (name === 'date') delete next.start;
    if (name === 'start') delete next.end;
    if (name === 'mode') delete next.campus;
    return next;
}
