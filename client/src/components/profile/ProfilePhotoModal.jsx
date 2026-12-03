import { useEffect, useRef, useState } from 'react';
import Modal from '../Modal.jsx';
import { PhotoCropSession } from '../../utils/photoCropSession.js';

const MAX_PHOTO_ZOOM = 3;
const PHOTO_ZOOM_STEP = 0.1;
const DEFAULT_CROP = { zoom: 1, horizontal: 50, vertical: 50 };
const ARROW_MOVES = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
};
const ARROW_ROTATIONS = { up: 0, right: 90, down: 180, left: 270 };

function CropArrow({ direction }) {
    return (
        <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 24 24"
            style={{ transform: `rotate(${ARROW_ROTATIONS[direction]}deg)` }}
        >
            <path d="M12 19V5m0 0-6 6m6-6 6 6" />
        </svg>
    );
}

function computeFramePx(viewport) {
    const availableWidth = Math.max(200, Math.min(560, viewport.width - 32) - 48);
    const availableHeight = Math.max(200, Math.min(640, viewport.height - 32) - 240);
    return Math.max(160, Math.min(320, availableWidth - 40, availableHeight - 40));
}

function computeStageMetrics(viewport, session) {
    const framePx = computeFramePx(viewport);
    if (!session || session.disposed) {
        return { framePx: framePx, imageStyle: undefined, frameStyle: undefined };
    }
    const bounds = session.getBounds();
    const displayScale = framePx / bounds.size;
    const offsetX = (bounds.width / 2 - bounds.x - bounds.size / 2) * displayScale;
    const offsetY = (bounds.height / 2 - bounds.y - bounds.size / 2) * displayScale;
    return {
        framePx: framePx,
        imageStyle: {
            width: `${session.source.width * displayScale}px`,
            height: `${session.source.height * displayScale}px`,
            left: `calc(50% + ${offsetX}px)`,
            top: `calc(50% + ${offsetY}px)`,
            transform: `translate(-50%, -50%) rotate(${session.rotation}deg)`,
        },
        frameStyle: {
            left: '50%',
            top: '50%',
            width: `${framePx}px`,
            height: `${framePx}px`,
            transform: 'translate(-50%, -50%)',
        },
    };
}

function clampPercent(value) {
    return Math.min(100, Math.max(0, value));
}

function computeDragPosition(drag, clientX, clientY) {
    const deltaX = clientX - drag.startX;
    const deltaY = clientY - drag.startY;
    const horizontalTravel = drag.imageWidth - drag.cropSize;
    const verticalTravel = drag.imageHeight - drag.cropSize;
    let horizontal = drag.startCrop.horizontal;
    let vertical = drag.startCrop.vertical;
    if (horizontalTravel > 0) {
        horizontal = clampPercent(drag.startCrop.horizontal - (deltaX / drag.displayScale / horizontalTravel) * 100);
    }
    if (verticalTravel > 0) {
        vertical = clampPercent(drag.startCrop.vertical - (deltaY / drag.displayScale / verticalTravel) * 100);
    }
    return { horizontal: horizontal, vertical: vertical, deltaX: deltaX, deltaY: deltaY };
}

function computeTapPosition(drag, clientX, clientY) {
    const horizontalTravel = drag.imageWidth - drag.cropSize;
    const verticalTravel = drag.imageHeight - drag.cropSize;
    const stageCenterX = drag.boundsLeft + drag.boundsWidth / 2;
    const stageCenterY = drag.boundsTop + drag.boundsHeight / 2;
    let horizontal = 50;
    let vertical = 50;
    if (horizontalTravel > 0) {
        const rawX = (horizontalTravel * drag.startCrop.horizontal) / 100 + (clientX - stageCenterX) / drag.displayScale;
        const clampedX = Math.min(horizontalTravel, Math.max(0, rawX));
        horizontal = (clampedX / horizontalTravel) * 100;
    }
    if (verticalTravel > 0) {
        const rawY = (verticalTravel * drag.startCrop.vertical) / 100 + (clientY - stageCenterY) / drag.displayScale;
        const clampedY = Math.min(verticalTravel, Math.max(0, rawY));
        vertical = (clampedY / verticalTravel) * 100;
    }
    return { horizontal: horizontal, vertical: vertical };
}

function applyInitialSessionState(session, initialCrop, initialRotation) {
    if (initialRotation) {
        session.rotation = initialRotation;
    }
    if (initialCrop) {
        session.crop = {
            zoom: initialCrop.zoom,
            horizontal: initialCrop.horizontal,
            vertical: initialCrop.vertical,
        };
    }
}

function PhotoCropToolbar({ zoom, onZoomOut, onZoomIn, onRotate, onApply, disabled }) {
    return (
        <div className="photo-crop-footer">
            <div className="photo-crop-toolbar">
                <div className="photo-crop-zoom-control">
                    <button
                        type="button"
                        aria-label="Zoom out"
                        onClick={onZoomOut}
                        disabled={disabled || zoom <= 1}
                    >
                        −
                    </button>
                    <span aria-live="polite">{Math.round(zoom * 100)}%</span>
                    <button
                        type="button"
                        aria-label="Zoom in"
                        onClick={onZoomIn}
                        disabled={disabled || zoom >= MAX_PHOTO_ZOOM}
                    >
                        +
                    </button>
                </div>
                <button
                    type="button"
                    className="photo-crop-rotate"
                    onClick={onRotate}
                    disabled={disabled}
                    aria-label="Rotate image 90 degrees clockwise"
                >
                    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
                        <path d="M20 11a8 8 0 1 1-2.34-5.66L20 8" />
                        <path d="M20 3v5h-5" />
                    </svg>
                    <span>Rotate</span>
                </button>
            </div>
            <button
                type="button"
                className="btn primary photo-crop-apply"
                onClick={onApply}
                disabled={disabled}
            >
                Use crop
            </button>
        </div>
    );
}

/**
 * Interactive crop and rotation modal backed by PhotoCropSession.
 */
export default function ProfilePhotoModal({
    isOpen,
    file,
    initialCrop = DEFAULT_CROP,
    initialRotation = 0,
    onApply,
    onClose,
}) {
    const [session, setSession] = useState(null);
    const [crop, setCrop] = useState(initialCrop || DEFAULT_CROP);
    const [isDragging, setIsDragging] = useState(false);
    const [cropError, setCropError] = useState('');
    const [viewport, setViewport] = useState(function () {
        return { width: window.innerWidth, height: window.innerHeight };
    });
    const dragRef = useRef(null);
    const sessionRef = useRef(null);

    useEffect(function () {
        if (!isOpen) {
            return undefined;
        }
        function handleResize() {
            setViewport({ width: window.innerWidth, height: window.innerHeight });
        }
        handleResize();
        window.addEventListener('resize', handleResize);
        return function () {
            window.removeEventListener('resize', handleResize);
        };
    }, [isOpen]);

    useEffect(function () {
        if (!isOpen || !file) {
            return undefined;
        }
        let cancelled = false;
        let createdSession = null;
        setCropError('');

        PhotoCropSession.fromFile(file)
            .then(function (loaded) {
                if (cancelled) {
                    loaded.dispose();
                    return;
                }
                createdSession = loaded;
                applyInitialSessionState(loaded, initialCrop, initialRotation);
                sessionRef.current = loaded;
                setSession(loaded);
                setCrop(Object.assign({}, loaded.crop));
            })
            .catch(function (error) {
                if (!cancelled) {
                    setCropError(error.message || 'This image could not be opened.');
                }
            });

        return function () {
            cancelled = true;
            dragRef.current = null;
            setIsDragging(false);
            if (createdSession) {
                createdSession.dispose();
            }
            if (sessionRef.current) {
                sessionRef.current.dispose();
                sessionRef.current = null;
            }
            setSession(null);
        };
    }, [isOpen, file, initialCrop, initialRotation]);

    if (!isOpen || !file) {
        return null;
    }

    const metrics = computeStageMetrics(viewport, session);
    let stageClassName = 'photo-crop-image-stage';
    if (isDragging) {
        stageClassName = 'photo-crop-image-stage is-dragging';
    }

    function syncCropFromSession() {
        if (!session) {
            return;
        }
        setCrop(Object.assign({}, session.crop));
        setCropError('');
    }

    function handleCancel() {
        dragRef.current = null;
        setIsDragging(false);
        if (sessionRef.current) {
            sessionRef.current.dispose();
            sessionRef.current = null;
        }
        onClose();
    }

    function handleKeyDown(event) {
        const movement = ARROW_MOVES[event.key];
        if (!movement || !session) {
            return;
        }
        event.preventDefault();
        session.pan(-movement[0] * 2, -movement[1] * 2);
        syncCropFromSession();
    }

function canStartPointerDrag(session, event) {
    if (!session || !event.isPrimary) {
        return false;
    }
    return event.button === 0;
}

function isMatchingPointerDrag(session, drag, pointerId) {
    if (!session || !drag) {
        return false;
    }
    return drag.pointerId === pointerId;
}

    function handlePointerDown(event) {
        if (!canStartPointerDrag(session, event)) {
            return;
        }
        const rect = event.currentTarget.getBoundingClientRect();
        const bounds = session.getBounds();
        dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            boundsLeft: rect.left,
            boundsTop: rect.top,
            boundsWidth: rect.width,
            boundsHeight: rect.height,
            imageWidth: bounds.width,
            imageHeight: bounds.height,
            cropSize: bounds.size,
            displayScale: metrics.framePx / bounds.size,
            startCrop: Object.assign({}, session.crop),
            moved: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        setIsDragging(true);
    }

    function handlePointerMove(event) {
        const drag = dragRef.current;
        if (!isMatchingPointerDrag(session, drag, event.pointerId)) {
            return;
        }
        const next = computeDragPosition(drag, event.clientX, event.clientY);
        if (Math.abs(next.deltaX) > 3 || Math.abs(next.deltaY) > 3) {
            drag.moved = true;
        }
        session.setPosition(next.horizontal, next.vertical);
        setCrop(Object.assign({}, session.crop));
    }

    function finishPointerDrag(event, allowTap) {
        const drag = dragRef.current;
        if (!isMatchingPointerDrag(session, drag, event.pointerId)) {
            return;
        }
        dragRef.current = null;
        setIsDragging(false);
        if (!drag.moved) {
            if (allowTap) {
                const tap = computeTapPosition(drag, event.clientX, event.clientY);
                session.setPosition(tap.horizontal, tap.vertical);
            } else {
                session.setPosition(drag.startCrop.horizontal, drag.startCrop.vertical);
            }
        }
        syncCropFromSession();
    }

    function handleZoomStep(direction) {
        if (!session) {
            return;
        }
        session.setZoom(session.crop.zoom + direction * PHOTO_ZOOM_STEP);
        syncCropFromSession();
    }

    function handleRotate() {
        if (!session) {
            return;
        }
        session.rotate90();
        syncCropFromSession();
    }

    function handleApply() {
        if (!session) {
            return;
        }
        try {
            const dataUrl = session.exportDataUrl();
            const appliedCrop = Object.assign({}, session.crop);
            const appliedRotation = session.rotation;
            session.dispose();
            sessionRef.current = null;
            onApply({
                dataUrl: dataUrl,
                crop: appliedCrop,
                rotation: appliedRotation,
            });
        } catch (error) {
            setCropError(error.message || 'Unable to prepare this photo.');
        }
    }

    return (
        <Modal
            title="Crop & rotate"
            onClose={handleCancel}
            className="photo-crop-dialog"
        >
            <div className="photo-crop-topbar">
                <button type="button" className="photo-crop-back" onClick={handleCancel} aria-label="Back to profile">
                    <CropArrow direction="left" />
                </button>
            </div>
            <div className="photo-crop-workspace">
                <div
                    className={stageClassName}
                    role="group"
                    tabIndex={0}
                    aria-label="Photo crop area"
                    aria-describedby="photo-crop-instructions"
                    onKeyDown={handleKeyDown}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={function (event) { finishPointerDrag(event, true); }}
                    onPointerCancel={function (event) { finishPointerDrag(event, false); }}
                >
                    {session && (
                        <img src={session.objectUrl} alt="" draggable="false" style={metrics.imageStyle} />
                    )}
                    <div className="photo-crop-frame" style={metrics.frameStyle} aria-hidden="true">
                        <span className="photo-crop-corner top-left" />
                        <span className="photo-crop-corner top-right" />
                        <span className="photo-crop-corner bottom-left" />
                        <span className="photo-crop-corner bottom-right" />
                    </div>
                </div>
            </div>
            {cropError && (
                <p className="photo-crop-error" role="alert">{cropError}</p>
            )}
            <p id="photo-crop-instructions" className="sr-only">
                Drag the image to reposition it, tap an area to center the crop there, or use the arrow keys.
            </p>
            <PhotoCropToolbar
                zoom={crop.zoom}
                onZoomOut={function () { handleZoomStep(-1); }}
                onZoomIn={function () { handleZoomStep(1); }}
                onRotate={handleRotate}
                onApply={handleApply}
                disabled={!session}
            />
        </Modal>
    );
}
