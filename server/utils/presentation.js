const format = require('./format.js');

const clock = require('./clock.js');
const { weeklySlotId, isWeeklySlotId } = require('./slotOccurrence.js');
const appointmentPolicy = require('../../shared/appointmentPolicy.mjs');
const schedulePolicy = require('../../shared/schedulePolicy.mjs');

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function defaultWeeklyHours(defaultLocation, secondArg) {
    var manilaLocation = typeof defaultLocation === 'string' && defaultLocation.trim() ? defaultLocation.trim() : '';
    var primaryCampus;
    var lagunaLocation;

    if (secondArg === 'Manila' || secondArg === 'Laguna' || !secondArg) {
        primaryCampus = secondArg === 'Laguna' ? 'Laguna' : 'Manila';
        lagunaLocation = manilaLocation;
    } else {
        lagunaLocation = typeof secondArg === 'string' && secondArg.trim() ? secondArg.trim() : manilaLocation;
        primaryCampus = 'Manila';
    }

    function row(day, enabled, start, end, location, campus) {
        return {
            day: day,
            enabled: enabled,
            intervals: [{ start: start, end: end, location: location, campus: campus }]
        };
    }

    return [
        row('Monday', true, '13:00', '15:00', manilaLocation, primaryCampus),
        row('Tuesday', true, '13:00', '15:00', lagunaLocation, 'Laguna'),
        row('Wednesday', false, '13:00', '15:00', manilaLocation, primaryCampus),
        row('Thursday', true, '10:00', '12:00', manilaLocation, primaryCampus),
        row('Friday', true, '09:00', '11:00', lagunaLocation, 'Laguna')
    ];
}

function requestDeadline(slot) {
    return appointmentPolicy.requestDeadline(clock.slotTime(slot));
}

function isRequestOpen(slot, now) {
    if (!slot || !(now instanceof Date) || !isFinite(now.getTime())) {
        return false;
    }
    return appointmentPolicy.isRequestOpen(clock.slotTime(slot), now.getTime());
}

function shouldAutoDecline(appointment, slot, now) {
    return Boolean(
        appointment != null
        && appointment.status === appointmentPolicy.PENDING
        && slot != null
        && appointmentPolicy.shouldAutoDecline(appointment, clock.slotTime(slot), now instanceof Date ? now.getTime() : NaN, true)
    );
}

function canManageAppointment(appointment, slot, now) {
    return (
        appointment != null
        && appointmentPolicy.ACTIVE.includes(appointment.status)
        && !shouldAutoDecline(appointment, slot, now)
        && clock.isFutureSlot(slot, now)
    );
}

function intervalsOf(row) {
    if (!row) {
        return [];
    }
    var rowLoc = typeof row.location === 'string' ? row.location : '';
    var rowCampus = typeof row.campus === 'string' ? row.campus : '';
    if (Array.isArray(row.intervals)) {
        return row.intervals.map(function (item) {
            return {
                start: item.start,
                end: item.end,
                location: typeof item.location === 'string' ? item.location : rowLoc,
                campus: typeof item.campus === 'string' && item.campus.trim() ? item.campus : rowCampus
            };
        });
    }
    return [{ start: row.start, end: row.end, location: rowLoc, campus: rowCampus }];
}

function facultyTransitions(appointment, slot, now) {
    if (appointment == null) {
        return [];
    }
    return appointmentPolicy.facultyTransitions(appointment.status, {
        requestOpen: isRequestOpen(slot, now),
        slotEnded: clock.hasEnded(slot, now),
        slotFuture: clock.isFutureSlot(slot, now)
    });
}

function maxPrefixedNumber(items, prefix) {
    var max = 0;
    var list = items || [];
    for (var i = 0; i < list.length; i++) {
        var id = (list[i] && list[i].id) || '';
        if (id.indexOf(prefix) !== 0) {
            continue;
        }
        var num = parseInt(id.slice(prefix.length), 10);
        if (!isNaN(num) && num > max) {
            max = num;
        }
    }
    return max;
}

function nextAppointmentId(appointments) {
    return 'a' + (maxPrefixedNumber(appointments, 'a') + 1);
}

function isValidTime(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function isValidCalendarDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    return format.toIso(format.parseDate(value)) === value;
}

function slotsOverlap(a, b) {
    return a.facultyId === b.facultyId
        && a.date === b.date
        && a.start < b.end
        && b.start < a.end;
}

function hasSlotOverlap(candidate, slots, ignoredId) {
    var list = slots || [];
    for (var i = 0; i < list.length; i++) {
        var existing = list[i];
        if (existing.id !== ignoredId && slotsOverlap(existing, candidate)) {
            return true;
        }
    }
    return false;
}

function validateSlot(slot, slots, ignoredId) {
    if (!slot || typeof slot.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(slot.date)
        || !isValidTime(slot.start) || !isValidTime(slot.end)) {
        return 'Enter a valid date and time.';
    }
    if (!isValidCalendarDate(slot.date)) {
        return 'Enter a valid calendar date.';
    }
    if (format.minutesBetween(slot.start, slot.end) !== 30) {
        return 'Each consultation slot must be 30 minutes.';
    }
    if (typeof slot.location !== 'string' || !slot.location.trim()) {
        return 'Enter a location or meeting details.';
    }
    if (slot.mode === 'in-person' && slot.campus !== 'Manila' && slot.campus !== 'Laguna') {
        return 'Choose a valid campus for an in-person consultation.';
    }
    if (hasSlotOverlap(slot, slots, ignoredId)) {
        return 'This time overlaps an existing slot.';
    }
    return '';
}

function normalizeWeeklyRows(weekly) {
    if (!Array.isArray(weekly)) {
        return [];
    }
    return weekly.map(function (row) {
        return {
            day: row && row.day ? row.day : '',
            enabled: Boolean(row && row.enabled),
            intervals: intervalsOf(row).map(function (item) {
                return {
                    start: typeof item.start === 'string' ? item.start.trim() : '',
                    end: typeof item.end === 'string' ? item.end.trim() : '',
                    location: typeof item.location === 'string' ? item.location.trim() : '',
                    campus: typeof item.campus === 'string' ? item.campus.trim() : ''
                };
            })
        };
    });
}

function normalizeExceptionRange(exception) {
    if (typeof exception === 'string') {
        return { start: exception, end: exception };
    }
    if (exception != null && typeof exception === 'object') {
        return { start: exception.start || '', end: exception.end || '' };
    }
    return { start: '', end: '' };
}

function exceptionIncludes(exceptions, date) {
    var list = exceptions || [];
    for (var i = 0; i < list.length; i++) {
        var range = normalizeExceptionRange(list[i]);
        if (range.start && range.end && range.start <= date && date <= range.end) {
            return true;
        }
    }
    return false;
}

function isValidException(exception) {
    var range = normalizeExceptionRange(exception);
    return isValidCalendarDate(range.start)
        && isValidCalendarDate(range.end)
        && range.start <= range.end;
}

function resolveIntervalLocation(interval, row, fallbackLocation) {
    if (interval && typeof interval.location === 'string' && interval.location.trim()) {
        return interval.location.trim();
    }
    if (row && typeof row.location === 'string' && row.location.trim()) {
        return row.location.trim();
    }
    return typeof fallbackLocation === 'string' ? fallbackLocation.trim() : '';
}

function validateDayRow(row, fallbackLocation) {
    if (!row) {
        return '';
    }
    var intervals = intervalsOf(row);
    var result = schedulePolicy.validateScheduleDay(Object.assign({}, row, { intervals: intervals }), {
        resolveLocation: function (interval) {
            return resolveIntervalLocation(interval, row, fallbackLocation);
        }
    });
    if (result == null) {
        return '';
    }

    var messages = {
        tooManyIntervals: 'use no more than ' + schedulePolicy.MAX_INTERVALS_PER_DAY + ' intervals.',
        missingIntervals: 'add at least one interval.',
        invalidInterval: 'choose a time range in 30-minute intervals.',
        missingLocation: 'enter a room or location for each time slot.',
        overlap: 'intervals must not overlap.',
        outOfOrder: 'arrange intervals chronologically without overlap.'
    };
    return row.day + ': ' + (messages[result.code] || 'check the intervals.');
}

function validateWeeklyHours(weekly, fallbackLocation) {
    if (!schedulePolicy.hasCompleteScheduleWeek(weekly)) {
        return 'Provide one weekly availability row for each weekday from Monday to Friday.';
    }
    for (var i = 0; i < weekly.length; i++) {
        var error = validateDayRow(weekly[i], fallbackLocation);
        if (error) {
            return error;
        }
    }
    return '';
}

function createSlotIdGenerator(slots) {
    var max = maxPrefixedNumber(slots, 'sl');
    return function () {
        max += 1;
        return 'sl' + (max < 10 ? '0' + max : String(max));
    };
}

function validateScheduleInputs(location, weekly, exceptions) {
    var weeklyError = validateWeeklyHours(weekly, location);
    if (weeklyError) {
        return weeklyError;
    }
    if (!Array.isArray(exceptions)) {
        return 'Choose a valid exception date range.';
    }
    if (exceptions.length > schedulePolicy.MAX_EXCEPTIONS) {
        return 'A schedule can include at most ' + schedulePolicy.MAX_EXCEPTIONS + ' exception ranges. Remove extra ranges before publishing.';
    }
    for (var i = 0; i < exceptions.length; i++) {
        if (!isValidException(exceptions[i])) {
            return 'Choose a valid exception date range.';
        }
    }
    return '';
}

function buildReferencedSlotMap(appointments) {
    var referenced = {};
    var list = appointments || [];
    for (var i = 0; i < list.length; i++) {
        referenced[list[i].slotId] = true;
    }
    return referenced;
}

function isRetainedSlot(slotItem, facultyId, today, exceptions, referenced) {
    if (slotItem.facultyId !== facultyId || slotItem.date < today || referenced[slotItem.id]) {
        return true;
    }
    return slotItem.source !== 'weekly' && !exceptionIncludes(exceptions, slotItem.date);
}

function buildWeekdayLookup(weekly) {
    var lookup = {};
    for (var i = 0; i < weekly.length; i++) {
        var row = weekly[i];
        if (row && typeof row.day === 'string') {
            lookup[row.day] = row;
        }
    }
    return lookup;
}

function resolveIntervalCampus(interval, row, fallbackCampus) {
    if (interval && typeof interval.campus === 'string' && interval.campus.trim()) {
        return interval.campus.trim();
    }
    if (row && typeof row.campus === 'string' && row.campus.trim()) {
        return row.campus.trim();
    }
    return typeof fallbackCampus === 'string' ? fallbackCampus.trim() : '';
}

function appendIntervalSlots(date, interval, context, result) {
    var start = interval.start;
    var slotLocation = resolveIntervalLocation(interval, context.dayRow, context.location);
    var slotCampus = resolveIntervalCampus(interval, context.dayRow, context.campus);
    while (start && start < interval.end) {
        var end = format.addMinutes(start, 30);
        if (!end || end > interval.end) {
            break;
        }
        var candidate = {
            facultyId: context.facultyId,
            date: date,
            start: start,
            end: end,
            mode: 'in-person',
            location: slotLocation,
            campus: slotCampus,
            source: 'weekly'
        };
        var id = weeklySlotId(candidate);
        if (!context.overrides.has(id) && clock.isFutureSlot(candidate, context.now) && !validateSlot(candidate, result)) {
            result.push(Object.assign({ id: id }, candidate));
        }
        start = end;
    }
}

function appendDateSlots(date, weekdayLookup, context, result) {
    var day = format.parseDate(date).getUTCDay();
    var dayName = DAY_NAMES[day];
    var row = weekdayLookup[dayName];
    if (day === 0 || day === 6 || !row || !row.enabled || exceptionIncludes(context.exceptions, date)) {
        return;
    }
    var dayContext = Object.assign({}, context, { dayRow: row });
    var intervals = intervalsOf(row);
    for (var i = 0; i < intervals.length; i++) {
        appendIntervalSlots(date, intervals[i], dayContext, result);
    }
}

function publishSchedule(options) {
    var exceptions = options.exceptions || [];
    var location = typeof options.location === 'string' ? options.location : '';
    var error = validateScheduleInputs(location, options.weekly, exceptions);
    if (error) {
        return { ok: false, error: error };
    }

    var numWeeks = Math.max(1, Math.min(16, Number(options.weeks) || 4));
    var until = format.addDays(options.today, numWeeks * 7 - 1);
    var referenced = buildReferencedSlotMap(options.appointments);
    var result = (options.slots || []).filter(function (slotItem) {
        return isRetainedSlot(slotItem, options.facultyId, options.today, exceptions, referenced);
    });
    // The ID of an edited recurrence still identifies its original date and time.
    var overrides = new Set(result.filter(function (slot) {
        return slot.source === 'manual' && isWeeklySlotId(slot.id);
    }).map(function (slot) { return slot.id; }));

    var weekdayLookup = buildWeekdayLookup(options.weekly);
    var context = {
        facultyId: options.facultyId,
        exceptions: exceptions,
        location: location.trim(),
        campus: typeof options.campus === 'string' ? options.campus.trim() : '',
        now: options.now || new Date(clock.slotTime({ date: options.today, start: '00:00' })),
        overrides: overrides
    };

    for (var date = options.today; date && date <= until; date = format.addDays(date, 1)) {
        appendDateSlots(date, weekdayLookup, context, result);
    }

    return { ok: true, slots: result };
}

function hasActiveHolder(appointments, slot, now) {
    var list = appointments || [];
    for (var i = 0; i < list.length; i++) {
        var a = list[i];
        if (a.slotId !== slot.id) {
            continue;
        }
        if (a.status === appointmentPolicy.CONFIRMED || (a.status === appointmentPolicy.PENDING && isRequestOpen(slot, now))) {
            return true;
        }
    }
    return false;
}

const presentation = {
    defaultWeeklyHours: defaultWeeklyHours,
    requestDeadline: requestDeadline,
    isRequestOpen: isRequestOpen,
    shouldAutoDecline: shouldAutoDecline,
    canManageAppointment: canManageAppointment,
    intervalsOf: intervalsOf,
    facultyTransitions: facultyTransitions,
    nextAppointmentId: nextAppointmentId,
    isValidTime: isValidTime,
    isValidCalendarDate: isValidCalendarDate,
    normalizeExceptionRange: normalizeExceptionRange,
    validateSlot: validateSlot,
    normalizeWeeklyRows: normalizeWeeklyRows,
    exceptionIncludes: exceptionIncludes,
    validateWeeklyHours: validateWeeklyHours,
    validateScheduleInputs: validateScheduleInputs,
    isValidException: isValidException,
    createSlotIdGenerator: createSlotIdGenerator,
    publishSchedule: publishSchedule,
    hasActiveHolder: hasActiveHolder
};

module.exports = presentation;
