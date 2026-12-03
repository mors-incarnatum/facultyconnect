import { useId } from 'react';

function AgendaScopeControls({
    scope,
    onScopeChange,
    openCount,
    countThisWeek,
    countNextWeek,
    sortBy,
    onSortChange,
    isFiltered,
    onClearFilters,
    sortId,
}) {
    const scopeOptions = [
        { value: 'all', label: `All upcoming (${openCount})` },
        { value: 'this-week', label: `This week (${countThisWeek})` },
        { value: 'next-week', label: `Next week (${countNextWeek})` },
    ];

    return (
        <div className="agenda-scope-row">
            <div className="agenda-scope-pills" role="group" aria-label="Date range scope">
                {scopeOptions.map(function (option) {
                    const active = scope === option.value;
                    let btnClass = 'agenda-scope-btn';
                    if (active) {
                        btnClass = 'agenda-scope-btn active';
                    }
                    return (
                        <button
                            key={option.value}
                            type="button"
                            className={btnClass}
                            onClick={function () { onScopeChange(option.value); }}
                            aria-pressed={active}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>

            <div className="agenda-sort-control">
                <label htmlFor={sortId}>Sort by:</label>
                <select
                    id={sortId}
                    className="agenda-sort-select"
                    value={sortBy}
                    onChange={function (event) { onSortChange(event.target.value); }}
                >
                    <option value="date">Date &amp; time (soonest first)</option>
                    <option value="faculty">Faculty name (A–Z)</option>
                    <option value="department">Department</option>
                </select>
                {isFiltered && (
                    <button
                        type="button"
                        className="agenda-reset-btn"
                        onClick={onClearFilters}
                        title="Reset all filters and sort order"
                    >
                        Reset filters
                    </button>
                )}
            </div>
        </div>
    );
}

function AgendaMoreFilters({
    facultyFilter,
    onFacultyFilterChange,
    facultyOptions,
    showFacultyFilter,
    timeFilter,
    onTimeFilterChange,
    fromDate,
    onFromDateChange,
    toDate,
    onToDateChange,
    invalidRange,
    hasExtraFilters,
    facultyId,
    timeId,
    fromId,
    toId,
}) {
    let activeLabel = '';
    if (hasExtraFilters) {
        activeLabel = ' (active)';
    }
    let toDescribedBy;
    if (invalidRange) {
        toDescribedBy = `${toId}-error`;
    }
    return (
        <details className="agenda-more-filters" open={hasExtraFilters}>
            <summary className="agenda-more-summary">
                More filters{activeLabel}
            </summary>
            <div className="agenda-filters-card">
                {showFacultyFilter && (
                    <div className="agenda-filter-field">
                        <label htmlFor={facultyId}>Faculty</label>
                        <select
                            id={facultyId}
                            value={facultyFilter}
                            onChange={function (event) { onFacultyFilterChange(event.target.value); }}
                        >
                            <option value="">All faculty ({facultyOptions.length})</option>
                            {facultyOptions.map(function (faculty) {
                                return <option key={faculty.id} value={faculty.id}>{faculty.name}</option>;
                            })}
                        </select>
                    </div>
                )}

                <div className="agenda-filter-field">
                    <label htmlFor={timeId}>Time of day</label>
                    <select
                        id={timeId}
                        value={timeFilter}
                        onChange={function (event) { onTimeFilterChange(event.target.value); }}
                    >
                        <option value="">Any time</option>
                        <option value="morning">Morning (before 12 PM)</option>
                        <option value="afternoon">Afternoon (12 PM onwards)</option>
                    </select>
                </div>

                <div className="agenda-filter-field">
                    <label htmlFor={fromId}>From date</label>
                    <input
                        id={fromId}
                        type="date"
                        value={fromDate}
                        onChange={function (event) { onFromDateChange(event.target.value); }}
                    />
                </div>

                <div className="agenda-filter-field">
                    <label htmlFor={toId}>Through date</label>
                    <input
                        id={toId}
                        type="date"
                        value={toDate}
                        aria-invalid={invalidRange || undefined}
                        aria-describedby={toDescribedBy}
                        onChange={function (event) { onToDateChange(event.target.value); }}
                    />
                    {invalidRange && <span id={`${toId}-error`} className="field-error" role="alert">Through must be on or after From.</span>}
                </div>
            </div>
        </details>
    );
}

export default function AgendaFilterBar({
    scope,
    onScopeChange,
    openCount,
    countThisWeek,
    countNextWeek,
    sortBy,
    onSortChange,
    facultyFilter,
    onFacultyFilterChange,
    facultyOptions,
    showFacultyFilter = true,
    timeFilter,
    onTimeFilterChange,
    fromDate,
    onFromDateChange,
    toDate,
    onToDateChange,
    invalidRange = false,
    isFiltered,
    onClearFilters,
}) {
    const baseId = useId();
    const sortId = `${baseId}-sort`;
    const facultyId = `${baseId}-faculty`;
    const timeId = `${baseId}-time`;
    const fromId = `${baseId}-from`;
    const toId = `${baseId}-to`;
    const hasExtraFilters = Boolean(facultyFilter || timeFilter || fromDate || toDate);

    return (
        <div className="agenda-header-controls">
            <AgendaScopeControls
                scope={scope}
                onScopeChange={onScopeChange}
                openCount={openCount}
                countThisWeek={countThisWeek}
                countNextWeek={countNextWeek}
                sortBy={sortBy}
                onSortChange={onSortChange}
                isFiltered={isFiltered}
                onClearFilters={onClearFilters}
                sortId={sortId}
            />
            <AgendaMoreFilters
                facultyFilter={facultyFilter}
                onFacultyFilterChange={onFacultyFilterChange}
                facultyOptions={facultyOptions}
                showFacultyFilter={showFacultyFilter}
                timeFilter={timeFilter}
                onTimeFilterChange={onTimeFilterChange}
                fromDate={fromDate}
                onFromDateChange={onFromDateChange}
                toDate={toDate}
                onToDateChange={onToDateChange}
                invalidRange={invalidRange}
                hasExtraFilters={hasExtraFilters}
                facultyId={facultyId}
                timeId={timeId}
                fromId={fromId}
                toId={toId}
            />
        </div>
    );
}
