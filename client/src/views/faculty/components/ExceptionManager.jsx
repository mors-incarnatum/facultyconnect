import Field from '../../../components/Field.jsx';
import { fmtShort } from '../../../utils/format.js';

export function normalizeException(exception) {
    if (typeof exception === 'string') {
        return { start: exception, end: exception };
    }
    return {
        start: (exception && exception.start) || '',
        end: (exception && exception.end) || '',
    };
}

export function exceptionKey(exception) {
    const range = normalizeException(exception);
    return `${range.start}-${range.end}`;
}

export default function ExceptionManager({
    today,
    lastDate,
    publishWeeks,
    date,
    endDate,
    exceptions,
    onStartDateChange,
    onEndDateChange,
    onAddException,
    onRemoveException,
}) {
    const horizonText = publishWeeks === 1
        ? '1 week'
        : `${publishWeeks} weeks`;

    return (
        <section className="card" id="exceptions" tabIndex={-1}>
            <h2>Date-specific overrides</h2>
            <p className="muted faculty-spaced">Block exam weeks, holidays, or one day.</p>
            <Field
                label="Exception start date"
                type="date"
                min={today}
                max={lastDate}
                value={date}
                onChange={onStartDateChange}
            />
            <Field
                label="Exception end date"
                type="date"
                min={date}
                max={lastDate}
                value={endDate}
                onChange={onEndDateChange}
            />
            <button className="btn block" type="button" onClick={onAddException}>Add exception</button>
            <ul className="exception-list">
                {exceptions.map(function (exception, index) {
                    const range = normalizeException(exception);
                    const key = exceptionKey(exception);
                    const label = range.start === range.end
                        ? fmtShort(range.start)
                        : `${fmtShort(range.start)} – ${fmtShort(range.end)}`;
                    return (
                        <li key={key}>
                            <span>{label} · Unavailable</span>
                            <button
                                type="button"
                                className="link-btn"
                                aria-label={`Remove exception ${index + 1}`}
                                onClick={function () { onRemoveException(key); }}
                            >
                                Remove
                            </button>
                        </li>
                    );
                })}
            </ul>
            <p className="muted small">
                {exceptions.length
                    ? `${exceptions.length} date ${exceptions.length === 1
                        ? 'exception'
                        : 'exceptions'}.`
                    : 'No exceptions added yet.'}{' '}
                Save changes publishes the next {horizonText}.
            </p>
        </section>
    );
}
