import { useEffect, useRef } from 'react';

export default function FormErrorSummary({ errors, title = 'Please review the following fields.', submitAttempt = 0 }) {
    const ref = useRef(null);
    const visibleErrors = Object.entries(errors || {}).filter(function ([, message]) {
        return typeof message === 'string' && message.trim().length > 0;
    });
    const hasErrors = visibleErrors.length > 0;
    const hadErrors = useRef(false);
    const previousSubmitAttempt = useRef(submitAttempt);

    useEffect(function () {
        const submittedAgain = previousSubmitAttempt.current !== submitAttempt;
        if (hasErrors && (!hadErrors.current || submittedAgain) && ref.current) {
            ref.current.focus();
        }
        hadErrors.current = hasErrors;
        previousSubmitAttempt.current = submitAttempt;
    }, [hasErrors, submitAttempt]);

    if (!hasErrors) {
        return null;
    }
    return (
        <div className="form-error" role="alert" tabIndex={-1} ref={ref} aria-label="Form errors">
            <strong>{title}</strong>
            <ul>
                {visibleErrors.map(function ([field, message]) {
                    return (
                        <li key={field}>
                            <a href={`#${field}`} onClick={function (event) {
                                event.preventDefault();
                                const target = document.getElementById(field)
                                    || Array.from(document.querySelectorAll('[name]')).find(function (node) { return node.name === field; });
                                if (target) {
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
