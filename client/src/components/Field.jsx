import { useId } from 'react';

function Field({ label, as = 'input', error, children, className = '', id, ...props }) {
    const Tag = as;
    const generatedId = useId();
    const inputId = id || props.id || generatedId;
    const errorId = `${inputId}-error`;
    const describedBy = [props['aria-describedby'], error
        ? errorId
        : '']
        .filter(Boolean)
        .join(' ') || undefined;

    const control = Object.assign({}, props, {
        id: inputId,
        'aria-invalid': error
            ? true
            : undefined,
        'aria-describedby': describedBy,
    });

    return (
        <div className={`field${error
            ? ' invalid'
            : ''}${className
            ? ` ${className}`
            : ''}`}>
            <span>
                <label htmlFor={inputId}>
                    {label}{props.required
                        ? ' (required)'
                        : ''}
                </label>
            </span>
            {children !== undefined
                ? <Tag {...control}>{children}</Tag>
                : <Tag {...control} />}
            {error && <span className="field-error" id={errorId} role="alert">{error}</span>}
        </div>
    );
}

export default Field;
