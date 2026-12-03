const enrollmentPolicy = require('../../shared/enrollmentPolicy.mjs');

function addUniqueValue(list, seen, value) {
    if (value && !seen[value]) {
        seen[value] = true;
        list.push(value);
    }
}

function matchesFacultySection(sec, term) {
    if (!sec || !sec.facultyId) {
        return false;
    }
    return !term || sec.term === term;
}

function ensureFacultyBucket(byFaculty, facultyId) {
    if (!byFaculty[facultyId]) {
        byFaculty[facultyId] = { courses: [], subjects: [], courseSeen: {}, subjectSeen: {} };
    }
    return byFaculty[facultyId];
}

function groupTeachingFieldsByFaculty(courseSections, term) {
    var byFaculty = {};
    var sections = courseSections || [];
    for (var i = 0; i < sections.length; i++) {
        var sec = sections[i];
        if (!matchesFacultySection(sec, term)) {
            continue;
        }
        var bucket = ensureFacultyBucket(byFaculty, sec.facultyId);
        addUniqueValue(bucket.courses, bucket.courseSeen, sec.courseCode);
        addUniqueValue(bucket.subjects, bucket.subjectSeen, sec.courseName);
    }
    return byFaculty;
}

function toPlainObject(doc) {
    if (doc && typeof doc.toObject === 'function') {
        return doc.toObject();
    }
    return Object.assign({}, doc);
}

function toFacultyWithTeachingFields(doc, byFaculty) {
    var plain = toPlainObject(doc);
    var derived = byFaculty[plain.id];
    if (derived) {
        plain.courses = derived.courses;
        plain.subjects = derived.subjects;
    } else {
        plain.courses = [];
        plain.subjects = [];
    }
    plain.offersGeneralConsultations = plain.offersGeneralConsultations === true;
    return plain;
}

/*
    derives `courses` (unique course codes) and `subjects` (unique course titles)
    from `CourseSection` records and attaches them to plain faculty objects
*/
function attachFacultyTeachingFields(facultyList, courseSections, term) {
    var byFaculty = groupTeachingFieldsByFaculty(courseSections, term);
    return (facultyList || []).map(function (doc) {
        return toFacultyWithTeachingFields(doc, byFaculty);
    });
}

module.exports = {
    weekdayOfIso: enrollmentPolicy.weekdayOfIso,
    getEnrolledSections: enrollmentPolicy.getEnrolledSections,
    getAllowedFacultyIds: enrollmentPolicy.getAllowedFacultyIds,
    findClassScheduleConflict: enrollmentPolicy.findClassScheduleConflict,
    attachFacultyTeachingFields: attachFacultyTeachingFields
};
