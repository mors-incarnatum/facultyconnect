const format = require('./format.js');
const clock = require('./clock.js');
const { weeklySlotId, isWeeklySlotId } = require('./slotOccurrence.js');
const appointmentPolicy = require('../../shared/appointmentPolicy.mjs');
const schedulePolicy = require('../../shared/schedulePolicy.mjs');

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function trimString(value) {
    if (typeof value !== 'string') {
        return '';
    }
    return value.trim();
}

function isValidDateInstance(value) {
    return value instanceof Date && isFinite(value.getTime());
}

function requestDeadline(slot) {
    return appointmentPolicy.requestDeadline(clock.slotTime(slot));
}

function isRequestOpen(slot, now) {
    if (!slot || !isValidDateInstance(now)) {
        return false;
    }
    return appointmentPolicy.isRequestOpen(clock.slotTime(slot), now.getTime());
}

function shouldAutoDecline(appointment, slot, now) {
    if (!appointment || !slot) {
        return false;
    }
    if (appointment.status !== appointmentPolicy.PENDING) {
        return false;
    }
    var nowMs = NaN;
    if (isValidDateInstance(now)) {
        nowMs = now.getTime();
    }
    return appointmentPolicy.shouldAutoDecline(appointment, clock.slotTime(slot), nowMs, true);
}

function canManageAppointment(appointment, slot, now) {
    if (appointment == null) {
        return false;
    }
    if (!appointmentPolicy.ACTIVE.includes(appointment.status)) {
        return false;
    }
    if (shouldAutoDecline(appointment, slot, now)) {
        return false;
    }
    return clock.isFutureSlot(slot, now);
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

function normalizeWeeklyInterval(item) {
    return {
        start: trimString(item && item.start),
        end: trimString(item && item.end),
        location: trimString(item && item.location),
        campus: trimString(item && item.campus)
    };
}

function normalizeWeeklyRow(row) {
    var day = '';
    if (row && row.day) {
        day = row.day;
    }
    return {
        day: day,
        enabled: Boolean(row && row.enabled),
        intervals: schedulePolicy.intervalsOf(row).map(normalizeWeeklyInterval)
    };
}

function normalizeWeeklyRows(weekly) {
    if (!Array.isArray(weekly)) {
        return [];
    }
    return weekly.map(normalizeWeeklyRow);
}

function createSlotIdGenerator(slots) {
    var max = maxPrefixedNumber(slots, 'sl');
    return function () {
        max += 1;
        if (max < 10) {
            return 'sl0' + max;
        }
        return 'sl' + max;
    };
}

function validateScheduleInputs(location, weekly, exceptions) {
    var weeklyError = schedulePolicy.validateWeeklyHours(weekly, location);
    if (weeklyError) {
        return weeklyError;
    }
    if (!Array.isArray(exceptions)) {
        return 'Choose a valid exception date range.';
    }
    if (exceptions.length > schedulePolicy.MAX_EXCEPTIONS) {
        return 'A schedule can include at most ' + schedulePolicy.MAX_EXCEPTIONS + ' exception ranges. Remove extra ranges before publishing.';
    }
    var hasInvalidException = exceptions.some(function (entry) {
        return !schedulePolicy.isValidException(entry);
    });
    if (hasInvalidException) {
        return 'Choose a valid exception date range.';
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

function shouldAlwaysKeepSlot(slotItem, context) {
    if (slotItem.facultyId !== context.facultyId || slotItem.date < context.today) {
        return true;
    }
    return Boolean(context.referenced[slotItem.id]);
}

function isRetainedSlot(slotItem, context) {
    if (shouldAlwaysKeepSlot(slotItem, context)) {
        return true;
    }
    return slotItem.source !== 'weekly'
        && !schedulePolicy.exceptionIncludes(context.exceptions, slotItem.date);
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

function buildWeeklySlotCandidate(date, start, end, details) {
    return {
        facultyId: details.facultyId,
        date: date,
        start: start,
        end: end,
        mode: 'in-person',
        location: details.location,
        campus: details.campus,
        source: 'weekly'
    };
}

function canPublishSlotCandidate(id, candidate, context, result) {
    if (context.overrides.has(id) || !clock.isFutureSlot(candidate, context.now)) {
        return false;
    }
    return !schedulePolicy.validateSlot(candidate, result);
}

function appendIntervalSlots(date, interval, context, result) {
    var start = interval.start;
    var details = {
        facultyId: context.facultyId,
        location: schedulePolicy.resolveIntervalLocation(interval, context.dayRow, context.location),
        campus: schedulePolicy.resolveIntervalCampus(interval, context.dayRow, context.campus)
    };
    while (start && start < interval.end) {
        var end = format.addMinutes(start, 30);
        if (!end || end > interval.end) {
            break;
        }
        var candidate = buildWeeklySlotCandidate(date, start, end, details);
        var id = weeklySlotId(candidate);
        if (canPublishSlotCandidate(id, candidate, context, result)) {
            result.push(Object.assign({ id: id }, candidate));
        }
        start = end;
    }
}

function findPublishableDayRow(date, weekdayLookup, exceptions) {
    var day = format.parseDate(date).getUTCDay();
    if (day === 0 || day === 6) {
        return null;
    }
    var row = weekdayLookup[DAY_NAMES[day]];
    if (!row || !row.enabled) {
        return null;
    }
    if (schedulePolicy.exceptionIncludes(exceptions, date)) {
        return null;
    }
    return row;
}

function appendDateSlots(date, weekdayLookup, context, result) {
    var row = findPublishableDayRow(date, weekdayLookup, context.exceptions);
    if (!row) {
        return;
    }
    var dayContext = Object.assign({}, context, { dayRow: row });
    var intervals = schedulePolicy.intervalsOf(row);
    for (var i = 0; i < intervals.length; i++) {
        appendIntervalSlots(date, intervals[i], dayContext, result);
    }
}

function retainExistingSlots(options, exceptions) {
    var retainContext = {
        facultyId: options.facultyId,
        today: options.today,
        exceptions: exceptions,
        referenced: buildReferencedSlotMap(options.appointments)
    };
    return (options.slots || []).filter(function (slotItem) {
        return isRetainedSlot(slotItem, retainContext);
    });
}

function buildOverrideIdSet(slots) {
    // The ID of an edited recurrence still identifies its original date and time.
    return new Set(slots.filter(function (slot) {
        return slot.source === 'manual' && isWeeklySlotId(slot.id);
    }).map(function (slot) {
        return slot.id;
    }));
}

function buildPublishContext(options, location, exceptions, overrides) {
    return {
        facultyId: options.facultyId,
        exceptions: exceptions,
        location: location.trim(),
        campus: trimString(options.campus),
        now: options.now || new Date(clock.slotTime({ date: options.today, start: '00:00' })),
        overrides: overrides
    };
}

function publishSchedule(options) {
    var exceptions = options.exceptions || [];
    var location = '';
    if (typeof options.location === 'string') {
        location = options.location;
    }
    var error = validateScheduleInputs(location, options.weekly, exceptions);
    if (error) {
        return { ok: false, error: error };
    }

    var numWeeks = Math.max(1, Math.min(16, Number(options.weeks) || 4));
    var until = format.addDays(options.today, numWeeks * 7 - 1);
    var result = retainExistingSlots(options, exceptions);
    var overrides = buildOverrideIdSet(result);
    var weekdayLookup = buildWeekdayLookup(options.weekly);
    var context = buildPublishContext(options, location, exceptions, overrides);

    for (var date = options.today; date && date <= until; date = format.addDays(date, 1)) {
        appendDateSlots(date, weekdayLookup, context, result);
    }

    return { ok: true, slots: result };
}

function isActiveSlotAppointment(appointment, slot, now) {
    if (appointment.status === appointmentPolicy.CONFIRMED) {
        return true;
    }
    return appointment.status === appointmentPolicy.PENDING && isRequestOpen(slot, now);
}

function hasActiveHolder(appointments, slot, now) {
    return (appointments || []).some(function (appointment) {
        return appointment.slotId === slot.id && isActiveSlotAppointment(appointment, slot, now);
    });
}

const presentation = {
    defaultWeeklyHours: schedulePolicy.defaultWeeklyHours,
    requestDeadline: requestDeadline,
    isRequestOpen: isRequestOpen,
    shouldAutoDecline: shouldAutoDecline,
    canManageAppointment: canManageAppointment,
    intervalsOf: schedulePolicy.intervalsOf,
    facultyTransitions: facultyTransitions,
    nextAppointmentId: nextAppointmentId,
    isValidTime: schedulePolicy.isValidTime,
    isValidCalendarDate: schedulePolicy.isValidCalendarDate,
    normalizeExceptionRange: schedulePolicy.normalizeExceptionRange,
    validateSlot: schedulePolicy.validateSlot,
    normalizeWeeklyRows: normalizeWeeklyRows,
    exceptionIncludes: schedulePolicy.exceptionIncludes,
    validateWeeklyHours: schedulePolicy.validateWeeklyHours,
    validateScheduleInputs: validateScheduleInputs,
    isValidException: schedulePolicy.isValidException,
    createSlotIdGenerator: createSlotIdGenerator,
    publishSchedule: publishSchedule,
    hasActiveHolder: hasActiveHolder
};

module.exports = presentation;
