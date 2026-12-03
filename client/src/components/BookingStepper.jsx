const STEPS = ['Faculty Chosen', 'Slot Selected', 'Add Topic', 'Confirmation'];

function BookingStepper({ current = 3 }) {
    return (
        <ol className="booking-stepper" aria-label="Consultation request progress">
            {STEPS.map(function (label, index) {
                const step = index + 1;
                let itemClassName = '';
                let indicator = step;
                if (step < current) {
                    itemClassName = 'complete';
                    indicator = '✓';
                }
                let ariaCurrent;
                if (step === current) {
                    ariaCurrent = 'step';
                }
                return (
                    <li
                        key={label}
                        className={itemClassName}
                        aria-current={ariaCurrent}
                    >
                        <span className="step-indicator" aria-hidden="true">
                            {indicator}
                        </span>
                        <span>
                            <span className="sr-only">Step </span>
                            {step}. {label}
                            {step < current && <span className="sr-only">, completed</span>}
                        </span>
                    </li>
                );
            })}
        </ol>
    );
}

export default BookingStepper;
