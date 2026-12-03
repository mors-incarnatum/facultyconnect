import { useEffect, useMemo, useState } from 'react';
import { getJson } from '../utils/api.js';
import { formatSectionSchedule } from '../utils/enrollment.js';
import {
    MAX_CLASS_ROWS,
    findClassScheduleConflict,
    hasDistinctCourseName,
} from '../../../shared/classSchedulePolicy.mjs';

function matchesSearch(sec, query) {
    if (!query) {
        return true;
    }
    const q = query.trim().toLowerCase();
    if (!q) {
        return true;
    }
    const meetingsText = (Array.isArray(sec.meetings) ? sec.meetings : [])
        .map(function (m) { return [m.campus, m.room, m.mode].filter(Boolean).join(' '); })
        .join(' ');
    const haystack = [
        sec.courseCode,
        sec.courseName,
        sec.section,
        sec.facultyName,
        sec.facultyDepartment,
        meetingsText,
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return haystack.includes(q);
}

export default function CourseSectionSelector({
    selectedIds = [],
    onChange,
    unassignedSections = [],
    onRemoveUnassigned,
    catalog,
    catalogLoading = false,
    catalogError = '',
    onRetryCatalog,
    disabled = false,
    error = '',
}) {
    const [search, setSearch] = useState('');
    const [internalCatalog, setInternalCatalog] = useState([]);
    const [internalLoading, setInternalLoading] = useState(false);
    const [internalError, setInternalError] = useState('');

    const usesExternalCatalog = catalog !== undefined;
    const sections = usesExternalCatalog ? (catalog || []) : internalCatalog;
    const isLoading = usesExternalCatalog ? catalogLoading : internalLoading;
    const loadError = usesExternalCatalog ? catalogError : internalError;

    function fetchInternalCatalog() {
        setInternalLoading(true);
        setInternalError('');
        getJson('/course-sections')
            .then(function (data) {
                setInternalCatalog(Array.isArray(data?.courseSections) ? data.courseSections : []);
            })
            .catch(function (err) {
                setInternalError(err?.message || 'Unable to load course sections.');
            })
            .finally(function () {
                setInternalLoading(false);
            });
    }

    useEffect(function () {
        if (!usesExternalCatalog) {
            fetchInternalCatalog();
        }
    }, [usesExternalCatalog]);

    const handleRetry = usesExternalCatalog ? onRetryCatalog : fetchInternalCatalog;

    const selectedSet = useMemo(function () {
        return new Set(selectedIds);
    }, [selectedIds]);

    const catalogById = useMemo(function () {
        const map = new Map();
        for (const sec of sections) {
            map.set(sec.id, sec);
        }
        return map;
    }, [sections]);

    const selectedCatalogSections = useMemo(function () {
        return selectedIds
            .map(function (id) { return catalogById.get(id); })
            .filter(Boolean);
    }, [selectedIds, catalogById]);

    const allSelectedSections = useMemo(function () {
        const seen = new Set();
        const combined = [];
        for (const sec of selectedCatalogSections.concat(unassignedSections || [])) {
            if (sec && !seen.has(sec.id)) {
                seen.add(sec.id);
                combined.push(sec);
            }
        }
        return combined;
    }, [selectedCatalogSections, unassignedSections]);

    const filteredSections = useMemo(function () {
        return sections.filter(function (sec) {
            return matchesSearch(sec, search);
        });
    }, [sections, search]);

    function handleToggle(secId) {
        if (disabled || typeof onChange !== 'function') {
            return;
        }
        if (selectedSet.has(secId)) {
            onChange(selectedIds.filter(function (id) { return id !== secId; }));
        } else {
            if (selectedIds.length >= MAX_CLASS_ROWS) {
                return;
            }
            onChange(selectedIds.concat(secId));
        }
    }

    return (
        <div className="course-selector">
            <div className="course-selector-head">
                <div className="course-selector-head-main">
                    <h2>Your enrolled sections</h2>
                    <span className="profile-count-chip">
                        {selectedIds.length} / {MAX_CLASS_ROWS} selected
                    </span>
                </div>
            </div>

            {error && (
                <div className="form-error" role="alert">
                    {error}
                </div>
            )}

            {unassignedSections.length > 0 && (
                <div className="unassigned-notice" role="status">
                    <div className="unassigned-notice-head">
                        <strong>Instructor unassigned</strong>
                        <span className="muted small">
                            These previously enrolled sections currently have no assigned instructor. You may keep them or remove them.
                        </span>
                    </div>
                    <ul className="unassigned-notice-list">
                        {unassignedSections.map(function (sec) {
                            const schedule = formatSectionSchedule(sec);
                            return (
                                <li key={sec.id} className="unassigned-notice-item">
                                    <div>
                                        <strong>{sec.courseCode} · {sec.section}</strong>
                                        {hasDistinctCourseName(sec) ? (
                                            <span className="muted small"> — {sec.courseName}</span>
                                        ) : null}
                                        {schedule ? (
                                            <div className="muted small">{schedule}</div>
                                        ) : null}
                                    </div>
                                    {typeof onRemoveUnassigned === 'function' && (
                                        <button
                                            type="button"
                                            className="btn sm btn-ghost-danger"
                                            disabled={disabled}
                                            onClick={function () { onRemoveUnassigned(sec.id); }}
                                        >
                                            Remove
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            {selectedCatalogSections.length > 0 && (
                <div className="selected-section-chips" aria-label="Selected course sections">
                    {selectedCatalogSections.map(function (sec) {
                        return (
                            <span key={sec.id} className="selected-section-chip">
                                <span>{sec.courseCode} · {sec.section}</span>
                                <button
                                    type="button"
                                    className="selected-section-chip-remove"
                                    disabled={disabled}
                                    aria-label={`Remove ${sec.courseCode} ${sec.section}`}
                                    onClick={function () { handleToggle(sec.id); }}
                                >
                                    ×
                                </button>
                            </span>
                        );
                    })}
                </div>
            )}

            <div className="course-selector-search">
                <input
                    type="search"
                    value={search}
                    disabled={disabled || isLoading}
                    placeholder="Search by course code, section, instructor, department, or campus..."
                    aria-label="Search course sections"
                    onChange={function (e) { setSearch(e.target.value); }}
                />
            </div>

            {isLoading ? (
                <p className="muted small">Loading available course sections…</p>
            ) : loadError ? (
                <div className="form-error" role="alert">
                    <span>{loadError}</span>
                    {typeof handleRetry === 'function' && (
                        <button
                            type="button"
                            className="btn sm"
                            style={{ marginLeft: 10 }}
                            onClick={handleRetry}
                        >
                            Retry
                        </button>
                    )}
                </div>
            ) : filteredSections.length === 0 ? (
                <p className="muted small course-selector-empty">
                    No matching course sections found. Sections appear once faculty publish their teaching loads for the term, and general consultations remain available where offered.
                </p>
            ) : (
                <div className="course-selector-list" role="group" aria-label="Available course sections">
                    {filteredSections.map(function (sec) {
                        const isSelected = selectedSet.has(sec.id);
                        const secCode = String(sec.courseCode || '').trim().toUpperCase();
                        const otherSelected = allSelectedSections.filter(function (item) {
                            return item.id !== sec.id;
                        });
                        const sameCourse = !isSelected && otherSelected.find(function (item) {
                            return String(item.courseCode || '').trim().toUpperCase() === secCode;
                        });
                        const conflict = !isSelected && !sameCourse
                            ? findClassScheduleConflict(sec, otherSelected)
                            : null;
                        const atLimit = !isSelected && selectedIds.length >= MAX_CLASS_ROWS;
                        const isDisabled = disabled || Boolean(sameCourse) || Boolean(conflict) || atLimit;

                        let badgeText = '';
                        if (sameCourse) {
                            badgeText = `Already enrolled in ${secCode}`;
                        } else if (conflict) {
                            badgeText = `Overlaps ${conflict.courseCode} (${conflict.section})`;
                        } else if (atLimit) {
                            badgeText = `Max ${MAX_CLASS_ROWS} sections reached`;
                        }

                        return (
                            <label
                                key={sec.id}
                                className={`course-section-card${isSelected ? ' is-selected' : ''}${isDisabled && !isSelected ? ' is-disabled' : ''}`}
                            >
                                <input
                                    type="checkbox"
                                    checked={isSelected}
                                    disabled={isDisabled}
                                    onChange={function () { handleToggle(sec.id); }}
                                />
                                <div className="course-section-card-body">
                                    <div className="course-section-card-top">
                                        <span className="course-section-title">
                                            <strong>{sec.courseCode} · {sec.section}</strong>
                                            {hasDistinctCourseName(sec) ? (
                                                <span className="muted small"> — {sec.courseName}</span>
                                            ) : null}
                                        </span>
                                        {badgeText && (
                                            <span className="course-section-badge">{badgeText}</span>
                                        )}
                                    </div>
                                    <div className="course-section-meta muted small">
                                        <span>{sec.facultyName || 'Instructor TBA'}{sec.facultyDepartment ? ` · ${sec.facultyDepartment}` : ''}</span>
                                    </div>
                                    <div className="course-section-schedule muted small">
                                        {formatSectionSchedule(sec) || 'Schedule TBA'}
                                    </div>
                                </div>
                            </label>
                        );
                    })}
                </div>
            )}

            <p className="muted small course-selector-helper">
                Sections appear once faculty publish their teaching loads for the term. General consultations remain available where offered.
            </p>
        </div>
    );
}
