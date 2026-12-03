import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE_SELECTOR = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable="false"])';

let openModalCount = 0;
let savedBodyOverflow = '';

function isElementFocusable(element) {
    if (element.disabled) {
        return false;
    }
    if (element.tabIndex < 0) {
        return false;
    }
    return element.getClientRects().length > 0;
}

function isPointOutsideBounds(clientX, clientY, bounds) {
    if (clientX < bounds.left || clientX > bounds.right) {
        return true;
    }
    return clientY < bounds.top || clientY > bounds.bottom;
}

function getFocusableControls(container) {
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementFocusable);
}

function Modal({ title, description, children, onClose, className = '' }) {
    const dialog = useRef(null);
    const titleId = useId();
    const descriptionId = useId();

    useEffect(function () {
        const element = dialog.current;
        if (!element) {
            return undefined;
        }
        const opener = document.activeElement;
        if (openModalCount === 0) {
            savedBodyOverflow = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
        }
        openModalCount += 1;

        if (!element.open) {
            element.showModal();
        }
        if (!element.contains(document.activeElement) || document.activeElement === element) {
            const controls = getFocusableControls(element);
            (controls[0] || element).focus({ preventScroll: true });
        }

        return function () {
            if (element.open) {
                element.close();
            }
            openModalCount = Math.max(0, openModalCount - 1);
            if (openModalCount === 0) {
                document.body.style.overflow = savedBodyOverflow;
            }
            if (opener && opener.isConnected) {
                opener.focus({ preventScroll: true });
            }
        };
    }, []);

    function handleBackdrop(event) {
        if (event.target !== event.currentTarget || event.detail === 0) {
            return;
        }
        const bounds = event.currentTarget.getBoundingClientRect();
        if (isPointOutsideBounds(event.clientX, event.clientY, bounds)) {
            onClose();
        }
    }

    function handleKeyDown(event) {
        if (event.key !== 'Tab') {
            return;
        }
        const controls = getFocusableControls(event.currentTarget);
        if (!controls.length) {
            event.preventDefault();
            return;
        }
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (document.activeElement === event.currentTarget) {
            event.preventDefault();
            if (event.shiftKey) {
                last.focus();
            } else {
                first.focus();
            }
            return;
        }
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    let describedBy;
    if (description) {
        describedBy = descriptionId;
    }

    return createPortal(
        <dialog
            ref={dialog}
            tabIndex={-1}
            className={`modal-dialog ${className}`.trim()}
            aria-labelledby={titleId}
            aria-describedby={describedBy}
            onClick={handleBackdrop}
            onKeyDown={handleKeyDown}
            onCancel={function (event) {
                event.preventDefault();
                onClose();
            }}
        >
            <div className="modal-panel">
                <h2 id={titleId}>{title}</h2>
                {description && <p className="muted" id={descriptionId}>{description}</p>}
                {children}
            </div>
        </dialog>,
        document.body
    );
}

export default Modal;
