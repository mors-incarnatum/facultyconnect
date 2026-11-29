const format = require('./format.js');

const clock = require('./clock.js');

const ACTIVE = ['pending', 'confirmed'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const AUTO_DECLINE_HOURS = 24;
const HOUR_MS = 60 * 60 * 1000;

function defaultWeeklyHours(defaultLocation, secondArg, thirdCampus) {
    var manilaLocation = typeof defaultLocation === 'string' && defaultLocation.trim() ? defaultLocation.trim() : '';
    var primaryCampus;
    var lagunaLocation;

    if (secondArg === 'Manila' || secondArg === 'Laguna' || !secondArg) {
        primaryCampus = secondArg === 'Laguna' ? 'Laguna' : 'Manila';
        lagunaLocation = manilaLocation;
    } else {
        lagunaLocation = typeof secondArg === 'string' && secondArg.trim() ? secondArg.trim() : manilaLocation;
        primaryCampus = thirdCampus === 'Laguna' ? 'Laguna' : 'Manila';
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
    return clock.slotTime(slot) - AUTO_DECLINE_HOURS * HOUR_MS;
}

function isRequestOpen(slot, now) {
    if (!slot || !(now instanceof Date) || !isFinite(now.getTime())) {
        return false;
    }
    var deadline = requestDeadline(slot);
    return isFinite(deadline) && now.getTime() < deadline;
}

function shouldAutoDecline(appointment, slot, now) {
    return Boolean(
        appointment != null
        && appointment.status === 'pending'
        && slot != null
        && !isRequestOpen(slot, now)
    );
}

function canManageAppointment(appointment, slot, now) {
    return (
        appointment != null
        && ACTIVE.indexOf(appointment.status) !== -1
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
    if (appointment.status === 'pending') {
        return isRequestOpen(slot, now) ? ['confirmed', 'declined'] : [];
    }
    if (appointment.status === 'confirmed') {
        if (clock.hasEnded(slot, now)) {
            return ['completed'];
        }
        if (clock.isFutureSlot(slot, now)) {
            return ['cancelled'];
        }
        return [];
    }
    return [];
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

function hasItemId(items, targetId) {
    var list = items || [];
    for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === targetId) {
            return true;
        }
    }
    return false;
}

function nextUserId(users, prefix) {
    return prefix + (maxPrefixedNumber(users, prefix) + 1);
}

function nextAppointmentId(appointments, requestedId) {
    if (requestedId && !hasItemId(appointments, requestedId)) {
        return requestedId;
    }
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

function isValidInterval(interval) {
    if (!interval || !isValidTime(interval.start) || !isValidTime(interval.end)) {
        return false;
    }
    var duration = format.minutesBetween(interval.start, interval.end);
    return duration > 0 && duration % 30 === 0;
}

function hasIntervalOverlap(intervals) {
    for (var i = 0; i < intervals.length; i++) {
        for (var j = i + 1; j < intervals.length; j++) {
            if (intervals[i].start < intervals[j].end && intervals[j].start < intervals[i].end) {
                return true;
            }
        }
    }
    return false;
}

function resolveIntervalLocation(interval, row, fallbackLocation) {
    if (interval && typeof interval.location === 'string') {
        return interval.location.trim();
    }
    if (row && typeof row.location === 'string' && row.location.trim()) {
        return row.location.trim();
    }
    return typeof fallbackLocation === 'string' ? fallbackLocation.trim() : '';
}

function validateDayRow(row, fallbackLocation) {
    if (!row || !row.enabled) {
        return '';
    }
    var intervals = intervalsOf(row);
    if (intervals.length === 0) {
        return row.day + ': add at least one interval.';
    }
    for (var i = 0; i < intervals.length; i++) {
        if (!isValidInterval(intervals[i])) {
            return row.day + ': choose a time range in 30-minute intervals.';
        }
        if (!resolveIntervalLocation(intervals[i], row, fallbackLocation)) {
            return row.day + ': enter a room or location for each timeslot.';
        }
    }
    if (hasIntervalOverlap(intervals)) {
        return row.day + ': intervals must not overlap.';
    }
    return '';
}

function validateWeeklyHours(weekly, fallbackLocation) {
    if (!Array.isArray(weekly)) {
        return 'Invalid weekly schedule.';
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
        if (clock.isFutureSlot(candidate, context.now) && !validateSlot(candidate, result)) {
            result.push(Object.assign({ id: context.nextId() }, candidate));
        }
        start = end;
    }
}

function appendDateSlots(date, weekdayLookup, context, result) {
    var day = format.parseDate(date).getDay();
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

    var weekdayLookup = buildWeekdayLookup(options.weekly);
    var context = {
        facultyId: options.facultyId,
        exceptions: exceptions,
        location: location.trim(),
        campus: typeof options.campus === 'string' ? options.campus.trim() : '',
        now: options.now || format.parseDate(options.today),
        nextId: options.nextId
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
        if (a.status === 'confirmed' || (a.status === 'pending' && isRequestOpen(slot, now))) {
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
    nextUserId: nextUserId,
    nextAppointmentId: nextAppointmentId,
    isValidTime: isValidTime,
    isValidCalendarDate: isValidCalendarDate,
    normalizeExceptionRange: normalizeExceptionRange,
    validateSlot: validateSlot,
    normalizeWeeklyRows: normalizeWeeklyRows,
    exceptionIncludes: exceptionIncludes,
    validateWeeklyHours: validateWeeklyHours,
    isValidException: isValidException,
    createSlotIdGenerator: createSlotIdGenerator,
    publishSchedule: publishSchedule,
    hasActiveHolder: hasActiveHolder
};

module.exports = presentation;
