import { MAX_CLASS_ROWS, findClassScheduleConflict } from '../../../shared/classSchedulePolicy.mjs';

export function getNextSectionIds(selectedIds, sectionId) {
    if (selectedIds.includes(sectionId)) {
        return selectedIds.filter(function (id) { return id !== sectionId; });
    }
    if (selectedIds.length >= MAX_CLASS_ROWS) {
        return selectedIds;
    }
    return selectedIds.concat(sectionId);
}

function matchesSectionSearch(section, query) {
    if (!query) return true;
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return true;
    let meetings = [];
    if (Array.isArray(section.meetings)) {
        meetings = section.meetings;
    }
    const meetingText = meetings
        .map(function (meeting) { return [meeting.campus, meeting.room, meeting.mode].filter(Boolean).join(' '); })
        .join(' ');
    const searchableText = [
        section.courseCode,
        section.courseName,
        section.section,
        section.facultyName,
        section.facultyDepartment,
        meetingText,
    ].filter(Boolean).join(' ').toLowerCase();
    return searchableText.includes(normalizedQuery);
}

export function getCourseSectionSelectionView(sections, selectedIds, unassignedSections, search) {
    const catalogById = new Map(sections.map(function (section) { return [section.id, section]; }));
    const selectedCatalogSections = selectedIds
        .map(function (id) { return catalogById.get(id); })
        .filter(Boolean);
    const uniqueSections = new Map();
    selectedCatalogSections.concat(unassignedSections).filter(Boolean).forEach(function (section) {
        if (!uniqueSections.has(section.id)) uniqueSections.set(section.id, section);
    });
    return {
        selectedCatalogSections,
        allSelectedSections: Array.from(uniqueSections.values()),
        filteredSections: sections.filter(function (section) { return matchesSectionSearch(section, search); }),
    };
}

function findSameCourseSelection(courseCode, isSelected, selectedSections, sectionId) {
    if (isSelected) return null;
    return selectedSections.find(function (item) {
        return item.id !== sectionId
            && String(item.courseCode || '').trim().toUpperCase() === courseCode;
    }) || null;
}

function describeEligibility({ sameCourse, conflict, atLimit, courseCode }) {
    if (sameCourse) return `Already enrolled in ${courseCode}`;
    if (conflict) return `Overlaps ${conflict.courseCode} (${conflict.section})`;
    if (atLimit) return `Max ${MAX_CLASS_ROWS} sections reached`;
    return '';
}

function isUnavailable(sameCourse, conflict, atLimit) {
    return Boolean(sameCourse || conflict || atLimit);
}

export function getSectionEligibility(section, selectedIds, selectedSections) {
    const isSelected = selectedIds.includes(section.id);
    const courseCode = String(section.courseCode || '').trim().toUpperCase();
    const otherSelected = selectedSections.filter(function (item) { return item.id !== section.id; });
    const sameCourse = findSameCourseSelection(courseCode, isSelected, otherSelected, section.id);
    let conflict = null;
    if (!isSelected && !sameCourse) {
        conflict = findClassScheduleConflict(section, otherSelected);
    }
    const atLimit = !isSelected && selectedIds.length >= MAX_CLASS_ROWS;
    return {
        isSelected,
        courseCode,
        sameCourse,
        conflict,
        atLimit,
        isUnavailable: isUnavailable(sameCourse, conflict, atLimit),
        badgeText: describeEligibility({ sameCourse, conflict, atLimit, courseCode }),
    };
}
