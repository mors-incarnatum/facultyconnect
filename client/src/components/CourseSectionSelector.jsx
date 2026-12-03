import { useMemo, useState } from 'react';
import { MAX_CLASS_ROWS } from '../../../shared/classSchedulePolicy.mjs';
import {
    getCourseSectionSelectionView,
    getNextSectionIds,
} from '../utils/courseSectionSelection.js';
import {
    CourseSectionResults,
    SelectedSectionChips,
    UnassignedSectionNotice,
} from './CourseSectionSelectorParts.jsx';
import useCourseSectionCatalog from '../hooks/useCourseSectionCatalog.js';

function canSearchCourseSections(disabled, isLoading) {
    if (disabled) {
        return false;
    }

    return !isLoading;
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
    const { sections, isLoading, loadError, handleRetry } = useCourseSectionCatalog({
        catalog,
        catalogLoading,
        catalogError,
        onRetryCatalog,
    });

    const selectionView = useMemo(function () {
        return getCourseSectionSelectionView(sections, selectedIds, unassignedSections, search);
    }, [sections, selectedIds, unassignedSections, search]);

    function handleToggle(secId) {
        if (disabled) return;
        if (typeof onChange !== 'function') return;
        onChange(getNextSectionIds(selectedIds, secId));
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

            <UnassignedSectionNotice
                sections={unassignedSections}
                onRemove={onRemoveUnassigned}
                disabled={disabled}
            />

            <SelectedSectionChips
                sections={selectionView.selectedCatalogSections}
                disabled={disabled}
                onRemove={handleToggle}
            />

            <div className="course-selector-search">
                <input
                    type="search"
                    value={search}
                    disabled={!canSearchCourseSections(disabled, isLoading)}
                    placeholder="Search by course code, section, instructor, department, or campus..."
                    aria-label="Search course sections"
                    onChange={function (e) { setSearch(e.target.value); }}
                />
            </div>

            <CourseSectionResults
                loading={isLoading}
                error={loadError}
                onRetry={handleRetry}
                noSections={sections.length === 0}
                sections={selectionView.filteredSections}
                selectedIds={selectedIds}
                selectedSections={selectionView.allSelectedSections}
                disabled={disabled}
                onToggle={handleToggle}
            />

            <p className="muted small course-selector-helper">
                Sections appear once faculty publish their teaching loads for the term. General consultations remain available where offered.
            </p>
        </div>
    );
}
