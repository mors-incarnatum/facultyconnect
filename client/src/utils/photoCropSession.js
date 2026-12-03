const ACCEPTED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_SOURCE_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_EXPORT_BYTES = 40 * 1024;
const MAX_PHOTO_ZOOM = 3;
const EXPORT_DIMENSION = 256;
const JPEG_QUALITY_LADDER = [0.84, 0.72, 0.6, 0.48, 0.36, 0.25];

function clamp(value, min, max) {
    if (value < min) {
        return min;
    }
    if (value > max) {
        return max;
    }
    return value;
}

function computePercent(offset, travel) {
    if (travel <= 0) {
        return 50;
    }
    return clamp((offset / travel) * 100, 0, 100);
}

function validatePhotoFile(file) {
    if (!file || !ACCEPTED_PHOTO_TYPES.includes(file.type)) {
        throw new Error('Choose a JPEG, PNG, or WebP image.');
    }
    if (file.size > MAX_PHOTO_SOURCE_BYTES) {
        throw new Error('Choose an image smaller than 10 MB.');
    }
}

function readImageDimensions(image) {
    return new Promise(function (resolve, reject) {
        image.onload = function () {
            resolve({ width: image.naturalWidth, height: image.naturalHeight });
        };
        image.onerror = function () {
            reject(new Error('This image could not be opened. Choose another file.'));
        };
    });
}

function decodedBase64ByteLength(dataUrl) {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    let paddingBytes = 0;
    if (base64.endsWith('==')) {
        paddingBytes = 2;
    } else if (base64.endsWith('=')) {
        paddingBytes = 1;
    }
    return Math.floor((base64.length * 3) / 4) - paddingBytes;
}

function drawCropToCanvas(image, source, bounds, rotation) {
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_DIMENSION;
    canvas.height = EXPORT_DIMENSION;
    const context = canvas.getContext('2d');
    if (!context) {
        throw new Error('Your browser could not prepare this image.');
    }
    const halfExport = EXPORT_DIMENSION / 2;
    const scale = EXPORT_DIMENSION / bounds.size;
    context.save();
    context.translate(
        halfExport + (bounds.width / 2 - bounds.x - bounds.size / 2) * scale,
        halfExport + (bounds.height / 2 - bounds.y - bounds.size / 2) * scale
    );
    context.scale(scale, scale);
    context.rotate((rotation * Math.PI) / 180);
    context.drawImage(image, -source.width / 2, -source.height / 2);
    context.restore();
    return canvas;
}

/**
 * Manages the lifecycle, crop geometry, rotation, and JPEG export for a local profile photo.
 */
export class PhotoCropSession {
    constructor({ objectUrl, image, source }) {
        this.objectUrl = objectUrl;
        this.image = image;
        this.source = { width: source.width, height: source.height };
        this.rotation = 0;
        this.crop = { zoom: 1, horizontal: 50, vertical: 50 };
        this.disposed = false;
    }

    /** Load and validate a File into an active PhotoCropSession. */
    static async fromFile(file) {
        validatePhotoFile(file);
        const objectUrl = URL.createObjectURL(file);
        try {
            const image = new Image();
            const dimensionsPromise = readImageDimensions(image);
            image.src = objectUrl;
            const dimensions = await dimensionsPromise;
            if (!dimensions.width || !dimensions.height) {
                throw new Error('This image has no readable dimensions.');
            }
            return new PhotoCropSession({
                objectUrl: objectUrl,
                image: image,
                source: dimensions,
            });
        } catch (error) {
            URL.revokeObjectURL(objectUrl);
            throw error;
        }
    }

    /** Return natural width and height adjusted for the current rotation. */
    getOrientedDimensions() {
        if (this.rotation % 180 !== 0) {
            return { width: this.source.height, height: this.source.width };
        }
        return { width: this.source.width, height: this.source.height };
    }

    /** Compute oriented dimensions, square crop size, and top-left crop coordinates. */
    getBounds() {
        const dimensions = this.getOrientedDimensions();
        const size = Math.min(dimensions.width, dimensions.height) / this.crop.zoom;
        return {
            width: dimensions.width,
            height: dimensions.height,
            size: size,
            x: ((dimensions.width - size) * this.crop.horizontal) / 100,
            y: ((dimensions.height - size) * this.crop.vertical) / 100,
        };
    }

    /** Update zoom clamped to [1, 3] while keeping the visual crop center aligned. */
    setZoom(nextZoom) {
        const zoom = Number(clamp(nextZoom, 1, MAX_PHOTO_ZOOM).toFixed(2));
        const current = this.getBounds();
        const size = Math.min(current.width, current.height) / zoom;
        const horizontalTravel = current.width - size;
        const verticalTravel = current.height - size;
        const x = clamp(current.x + current.size / 2 - size / 2, 0, Math.max(0, horizontalTravel));
        const y = clamp(current.y + current.size / 2 - size / 2, 0, Math.max(0, verticalTravel));
        this.crop = {
            zoom: zoom,
            horizontal: computePercent(x, horizontalTravel),
            vertical: computePercent(y, verticalTravel),
        };
        return Object.assign({}, this.crop);
    }

    /** Shift horizontal and vertical crop percentages, clamped to [0, 100]. */
    pan(dx, dy) {
        this.crop = {
            zoom: this.crop.zoom,
            horizontal: clamp(this.crop.horizontal + dx, 0, 100),
            vertical: clamp(this.crop.vertical + dy, 0, 100),
        };
        return Object.assign({}, this.crop);
    }

    /** Set absolute horizontal and vertical crop percentages, clamped to [0, 100]. */
    setPosition(horizontal, vertical) {
        this.crop = {
            zoom: this.crop.zoom,
            horizontal: clamp(horizontal, 0, 100),
            vertical: clamp(vertical, 0, 100),
        };
        return Object.assign({}, this.crop);
    }

    /** Rotate 90 degrees clockwise while preserving the visual crop center. */
    rotate90() {
        const bounds = this.getBounds();
        const x = bounds.height - bounds.y - bounds.size;
        const y = bounds.x;
        this.rotation = (this.rotation + 90) % 360;
        const nextDimensions = this.getOrientedDimensions();
        const horizontalTravel = nextDimensions.width - bounds.size;
        const verticalTravel = nextDimensions.height - bounds.size;
        this.crop = {
            zoom: this.crop.zoom,
            horizontal: computePercent(x, horizontalTravel),
            vertical: computePercent(y, verticalTravel),
        };
        return {
            crop: Object.assign({}, this.crop),
            rotation: this.rotation,
        };
    }

    /** Restore crop and rotation back to their defaults. */
    reset() {
        this.rotation = 0;
        this.crop = { zoom: 1, horizontal: 50, vertical: 50 };
    }

    /** Render the current crop to a 256x256 JPEG data URL within maxBytes. */
    exportDataUrl(maxBytes = DEFAULT_MAX_EXPORT_BYTES) {
        if (this.disposed || !this.image) {
            throw new Error('This photo editor session is no longer active.');
        }
        const bounds = this.getBounds();
        const canvas = drawCropToCanvas(this.image, this.source, bounds, this.rotation);
        for (const quality of JPEG_QUALITY_LADDER) {
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            if (decodedBase64ByteLength(dataUrl) <= maxBytes) {
                return dataUrl;
            }
        }
        throw new Error('This image could not be reduced below 40 KB. Choose a simpler or smaller image.');
    }

    /** Revoke the underlying object URL and release image references idempotently. */
    dispose() {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        if (this.objectUrl) {
            URL.revokeObjectURL(this.objectUrl);
            this.objectUrl = '';
        }
        this.image = null;
    }
}
