import { useId } from 'react';

function Field({ label, as = 'input', error, children, className = '', id, ...props }) {
    const Tag = as;
    const generatedId = useId();
    const inputId = id || props.id || generatedId;
    const errorId = `${inputId}-error`;
    let errorPart = '';
    let ariaInvalid;
    let invalidClass = '';
    if (error) {
        errorPart = errorId;
        ariaInvalid = true;
        invalidClass = ' invalid';
    }
    const describedBy = [props['aria-describedby'], errorPart]
        .filter(Boolean)
        .join(' ') || undefined;

    const control = Object.assign({}, props, {
        id: inputId,
        'aria-invalid': ariaInvalid,
        'aria-describedby': describedBy,
    });

    let extraClass = '';
    if (className) {
        extraClass = ` ${className}`;
    }

    let requiredSuffix = '';
    if (props.required) {
        requiredSuffix = ' (required)';
    }

    let fieldControl = <Tag {...control} />;
    if (children !== undefined) {
        fieldControl = <Tag {...control}>{children}</Tag>;
    }

    return (
        <div className={`field${invalidClass}${extraClass}`}>
            <span>
                <label htmlFor={inputId}>
                    {label}{requiredSuffix}
                </label>
            </span>
            {fieldControl}
            {error && <span className="field-error" id={errorId} role="alert">{error}</span>}
        </div>
    );
}

export default Field;
