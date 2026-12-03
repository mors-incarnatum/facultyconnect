import { formatSectionSchedule } from '../utils/enrollment.js';
import { getSectionEligibility } from '../utils/courseSectionSelection.js';
import { hasDistinctCourseName } from '../../../shared/classSchedulePolicy.mjs';

export function UnassignedSectionNotice({ sections, onRemove, disabled }) {
    if (!sections.length) return null;
    return (
        <div className="unassigned-notice" role="status">
            <div className="unassigned-notice-head">
                <strong>Instructor unassigned</strong>
                <span className="muted small">
                    These previously enrolled sections currently have no assigned instructor. You may keep them or remove them.
                </span>
            </div>
            <ul className="unassigned-notice-list">
                {sections.map(function (sec) {
                    const schedule = formatSectionSchedule(sec);
                    let courseNameNode = null;
                    if (hasDistinctCourseName(sec)) {
                        courseNameNode = <span className="muted small"> — {sec.courseName}</span>;
                    }
                    let scheduleNode = null;
                    if (schedule) {
                        scheduleNode = <div className="muted small">{schedule}</div>;
                    }
                    return (
                        <li key={sec.id} className="unassigned-notice-item">
                            <div>
                                <strong>{sec.courseCode} · {sec.section}</strong>
                                {courseNameNode}
                                {scheduleNode}
                            </div>
                            {typeof onRemove === 'function' && (
                                <button
                                    type="button"
                                    className="btn sm btn-ghost-danger"
                                    disabled={disabled}
                                    onClick={function () { onRemove(sec.id); }}
                                >
                                    Remove
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export function SelectedSectionChips({ sections, disabled, onRemove }) {
    if (!sections.length) return null;
    return (
        <div className="selected-section-chips" aria-label="Selected course sections">
            {sections.map(function (sec) {
                return (
                    <span key={sec.id} className="selected-section-chip">
                        <span>{sec.courseCode} · {sec.section}</span>
                        <button
                            type="button"
                            className="selected-section-chip-remove"
                            disabled={disabled}
                            aria-label={`Remove ${sec.courseCode} ${sec.section}`}
                            onClick={function () { onRemove(sec.id); }}
                        >
                            ×
                        </button>
                    </span>
                );
            })}
        </div>
    );
}

export function AvailableSectionList({ sections, selectedIds, selectedSections, disabled, onToggle }) {
    return (
        <div className="course-selector-list" role="group" aria-label="Available course sections">
            {sections.map(function (sec) {
                const eligibility = getSectionEligibility(sec, selectedIds, selectedSections);
                const isDisabled = disabled || eligibility.isUnavailable;
                let cardClassName = 'course-section-card';
                if (eligibility.isSelected) {
                    cardClassName += ' is-selected';
                }
                if (isDisabled && !eligibility.isSelected) {
                    cardClassName += ' is-disabled';
                }
                let distinctCourseNameNode = null;
                if (hasDistinctCourseName(sec)) {
                    distinctCourseNameNode = <span className="muted small"> — {sec.courseName}</span>;
                }
                let departmentSuffix = '';
                if (sec.facultyDepartment) {
                    departmentSuffix = ` · ${sec.facultyDepartment}`;
                }
                return (
                    <label
                        key={sec.id}
                        className={cardClassName}
                    >
                        <input
                            type="checkbox"
                            checked={eligibility.isSelected}
                            disabled={isDisabled}
                            onChange={function () { onToggle(sec.id); }}
                        />
                        <div className="course-section-card-body">
                            <div className="course-section-card-top">
                                <span className="course-section-title">
                                    <strong>{sec.courseCode} · {sec.section}</strong>
                                    {distinctCourseNameNode}
                                </span>
                                {eligibility.badgeText && (
                                    <span className="course-section-badge">{eligibility.badgeText}</span>
                                )}
                            </div>
                            <div className="course-section-meta muted small">
                                <span>{sec.facultyName || 'Instructor TBA'}{departmentSuffix}</span>
                            </div>
                            <div className="course-section-schedule muted small">
                                {formatSectionSchedule(sec) || 'Schedule TBA'}
                            </div>
                        </div>
                    </label>
                );
            })}
        </div>
    );
}

export function CourseSectionResults({
    loading,
    error,
    onRetry,
    noSections,
    sections,
    selectedIds,
    selectedSections,
    disabled,
    onToggle,
}) {
    if (loading) return <p className="muted small">Loading available course sections…</p>;
    if (error) {
        return (
            <div className="form-error" role="alert">
                <span>{error}</span>
                {typeof onRetry === 'function' && (
                    <button type="button" className="btn sm" style={{ marginLeft: 10 }} onClick={onRetry}>
                        Retry
                    </button>
                )}
            </div>
        );
    }
    if (!sections.length) {
        let emptyMessage = 'No course sections match your search.';
        if (noSections) {
            emptyMessage = 'No course sections are available for the current term.';
        }
        return (
            <p className="muted small course-selector-empty">
                {emptyMessage}
            </p>
        );
    }
    return (
        <AvailableSectionList
            sections={sections}
            selectedIds={selectedIds}
            selectedSections={selectedSections}
            disabled={disabled}
            onToggle={onToggle}
        />
    );
}
