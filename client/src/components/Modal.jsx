import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE_SELECTOR = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable="false"])';

let openModalCount = 0;
let savedBodyOverflow = '';

function getFocusableControls(container) {
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(function (element) {
        return !element.disabled && element.tabIndex >= 0 && element.getClientRects().length > 0;
    });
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
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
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
            (event.shiftKey
                ? last
                : first).focus();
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

    return createPortal(
        <dialog
            ref={dialog}
            tabIndex={-1}
            className={`modal-dialog ${className}`.trim()}
            aria-labelledby={titleId}
            aria-describedby={description
                ? descriptionId
                : undefined}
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
