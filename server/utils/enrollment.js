// weekday names indexed by Date.prototype.getDay()
var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/*
    resolves the weekday name (e.g. 'Monday') for an ISO date string (YYYY-MM-DD)
*/
function weekdayOfIso(isoDate) {
    if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        return '';
    }
    var parts = isoDate.split('-').map(Number);
    var year = parts[0];
    var month = parts[1];
    var day = parts[2];
    var date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        return '';
    }
    return WEEKDAYS[date.getUTCDay()] || '';
}

/*
    filters all course sections down to those the student is enrolled in for their active term
*/
function getEnrolledSections(student, allSections, overrideTerm) {
    if (!student || !Array.isArray(student.enrolledSectionIds) || student.enrolledSectionIds.length === 0) {
        return [];
    }
    var term = overrideTerm || student.enrolledTerm || '';
    var idSet = {};
    for (var i = 0; i < student.enrolledSectionIds.length; i++) {
        idSet[student.enrolledSectionIds[i]] = true;
    }
    return (allSections || []).filter(function (sec) {
        if (!idSet[sec.id]) {
            return false;
        }
        return !term || sec.term === term;
    });
}

/*
    returns unique faculty IDs handling the student's enrolled sections
*/
function getAllowedFacultyIds(enrolledSections) {
    var seen = {};
    var ids = [];
    for (var i = 0; i < (enrolledSections || []).length; i++) {
        var fid = enrolledSections[i].facultyId;
        if (fid && !seen[fid]) {
            seen[fid] = true;
            ids.push(fid);
        }
    }
    return ids;
}

/*
    checks whether a consultation slot overlaps with any enrolled class section's weekday & time window
    returns the first conflicting CourseSection object, or null if no conflict exists
*/
function findClassScheduleConflict(slot, enrolledSections) {
    if (!slot || !slot.date || !slot.start || !slot.end || !Array.isArray(enrolledSections) || !enrolledSections.length) {
        return null;
    }
    var dayName = weekdayOfIso(slot.date);
    if (!dayName) {
        return null;
    }
    for (var i = 0; i < enrolledSections.length; i++) {
        var sec = enrolledSections[i];
        var meetings = Array.isArray(sec.meetings) ? sec.meetings : [];
        for (var meetingIndex = 0; meetingIndex < meetings.length; meetingIndex++) {
            var meeting = meetings[meetingIndex];
            if (meeting.day === dayName && meeting.start < slot.end && slot.start < meeting.end) {
                var plainSection = typeof sec.toObject === 'function' ? sec.toObject() : sec;
                return Object.assign({}, plainSection, {
                    start: meeting.start,
                    end: meeting.end,
                    conflictMeeting: meeting
                });
            }
        }
    }
    return null;
}

/*
    derives `courses` (unique course codes) and `subjects` (unique course titles)
    from `CourseSection` records and attaches them to plain faculty objects
*/
function attachFacultyTeachingFields(facultyList, courseSections, term) {
    var byFaculty = {};
    var sections = courseSections || [];
    for (var i = 0; i < sections.length; i++) {
        var sec = sections[i];
        if (!sec || !sec.facultyId) {
            continue;
        }
        if (term && sec.term !== term) {
            continue;
        }
        if (!byFaculty[sec.facultyId]) {
            byFaculty[sec.facultyId] = { courses: [], subjects: [], courseSeen: {}, subjectSeen: {} };
        }
        var bucket = byFaculty[sec.facultyId];
        if (sec.courseCode && !bucket.courseSeen[sec.courseCode]) {
            bucket.courseSeen[sec.courseCode] = true;
            bucket.courses.push(sec.courseCode);
        }
        if (sec.courseName && !bucket.subjectSeen[sec.courseName]) {
            bucket.subjectSeen[sec.courseName] = true;
            bucket.subjects.push(sec.courseName);
        }
    }

    return (facultyList || []).map(function (doc) {
        var plain = doc && typeof doc.toObject === 'function' ? doc.toObject() : Object.assign({}, doc);
        var derived = byFaculty[plain.id];
        plain.courses = derived ? derived.courses : [];
        plain.subjects = derived ? derived.subjects : [];
        plain.offersGeneralConsultations = plain.offersGeneralConsultations === true;
        return plain;
    });
}

module.exports = {
    weekdayOfIso: weekdayOfIso,
    getEnrolledSections: getEnrolledSections,
    getAllowedFacultyIds: getAllowedFacultyIds,
    findClassScheduleConflict: findClassScheduleConflict,
    attachFacultyTeachingFields: attachFacultyTeachingFields
};
