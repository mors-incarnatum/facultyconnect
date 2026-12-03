import Field from '../../../components/Field.jsx';
import { departments } from '../../../utils/presentation.js';

export function ViewModeToggle({ view, onSelectView }) {
    return (
        <div className="toggle auto" role="group" aria-label="View">
            <button
                type="button"
                aria-pressed={view === 'list'}
                onClick={function () { onSelectView('list'); }}
            >
                List
            </button>
            <button
                type="button"
                aria-pressed={view === 'calendar'}
                onClick={function () { onSelectView('calendar'); }}
            >
                Calendar
            </button>
        </div>
    );
}

export default function FacultySearchControls({
    view,
    filters,
    q,
    dept,
    resultCount,
    loading,
    error,
    onRetry,
    retryLabel = 'Try again',
    showToolbar,
    onChange,
    onSubmit,
    onSelectView,
}) {
    let optionsClass = 'faculty-search-options ';
    if (view === 'list') {
        optionsClass = 'faculty-search-options list-search-options';
    }

    let statusText = `${resultCount} faculty · ${dept || 'All departments'}`;
    if (q) {
        statusText += ` · “${q}”`;
    }
    if (loading) {
        statusText = 'Searching faculty…';
    }

    return (
        <>
            <details
                className={optionsClass}
                open={view === 'list'}
            >
                <summary>Search and filter faculty</summary>
                <form className="search-bar" onSubmit={onSubmit} role="search">
                    <Field
                        name="q"
                        label="Search faculty"
                        value={filters.q}
                        onChange={onChange}
                        placeholder="Search by name, department, or subject"
                        maxLength={100}
                    />
                    <Field name="dept" label="Department" as="select" value={filters.dept} onChange={onChange}>
                        <option value="">All departments</option>
                        {departments.map(function (d) {
                            return <option key={d} value={d}>{d}</option>;
                        })}
                    </Field>
                    <button className="btn primary" type="submit">Search</button>
                </form>
            </details>

            {error && (
                <div className="form-error" role="alert">
                    {error}
                    {onRetry && <button className="btn" type="button" onClick={onRetry} style={{ marginLeft: 8 }}>{retryLabel}</button>}
                </div>
            )}

            {showToolbar && (
                <div className="toolbar">
                    <strong className="muted small" role="status">
                        {statusText}
                    </strong>
                    <ViewModeToggle view={view} onSelectView={onSelectView} />
                </div>
            )}
        </>
    );
}
