import { useEffect, useRef } from 'react';

export default function FormErrorSummary({ errors, title = 'Please review the following fields.' }) {
    const ref = useRef(null);
    const hasErrors = Object.keys(errors || {}).length > 0;
    const hadErrors = useRef(false);

    useEffect(function () {
        if (hasErrors && !hadErrors.current && ref.current) ref.current.focus();
        hadErrors.current = hasErrors;
    }, [hasErrors]);

    if (!hasErrors) return null;
    return (
        <div className="form-error" role="alert" tabIndex={-1} ref={ref} aria-label="Form errors">
            <strong>{title}</strong>
            <ul>
                {Object.entries(errors).map(function ([field, message]) {
                    return (
                        <li key={field}>
                            <a href={`#${field}`} onClick={function (event) {
                                const target = document.getElementById(field)
                                    || Array.from(document.querySelectorAll('[name]')).find(function (node) { return node.name === field; });
                                if (target) {
                                    event.preventDefault();
                                    target.focus();
                                }
                            }}>
                                {message}
                            </a>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
