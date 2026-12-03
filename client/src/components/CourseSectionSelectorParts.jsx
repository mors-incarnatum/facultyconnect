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
                    return (
                        <li key={sec.id} className="unassigned-notice-item">
                            <div>
                                <strong>{sec.courseCode} · {sec.section}</strong>
                                {hasDistinctCourseName(sec)
                                    ? <span className="muted small"> — {sec.courseName}</span>
                                    : null}
                                {schedule ? <div className="muted small">{schedule}</div> : null}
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
                return (
                    <label
                        key={sec.id}
                        className={`course-section-card${eligibility.isSelected
                            ? ' is-selected'
                            : ''}${isDisabled && !eligibility.isSelected
                            ? ' is-disabled'
                            : ''}`}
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
                                    {hasDistinctCourseName(sec)
                                        ? <span className="muted small"> — {sec.courseName}</span>
                                        : null}
                                </span>
                                {eligibility.badgeText && (
                                    <span className="course-section-badge">{eligibility.badgeText}</span>
                                )}
                            </div>
                            <div className="course-section-meta muted small">
                                <span>{sec.facultyName || 'Instructor TBA'}{sec.facultyDepartment
                                    ? ` · ${sec.facultyDepartment}`
                                    : ''}</span>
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
        return (
            <p className="muted small course-selector-empty">
                {noSections ? 'No course sections are available for the current term.' : 'No course sections match your search.'}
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
