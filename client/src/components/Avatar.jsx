import { useState } from 'react';
import { initials } from '../utils/format.js';
import { personColor } from '../utils/presentation.js';

const AVATAR_DIMENSIONS = {
    sm: 36,
    lg: 64,
    xl: 96,
};

const IMAGE_SRC_PATTERN = /^(?:\/|https?:\/\/|data:image\/)/i;

const PRESET_AVATAR_STYLES = {
    'Green monogram': { background: 'var(--green)', color: 'var(--surface)' },
    'Blue monogram': { background: '#2c4e6c', color: 'var(--surface)' },
};

export default function Avatar({ person, size = '' }) {
    const [failedSrc, setFailedSrc] = useState('');
    const name = person?.name || '';
    const avatarSrc = person?.avatar || person?.photo || '';
    const isImageSrc = IMAGE_SRC_PATTERN.test(avatarSrc);
    const imgFailed = isImageSrc && failedSrc === avatarSrc;
    const showImage = isImageSrc && !imgFailed;
    const presetStyle = !showImage ? PRESET_AVATAR_STYLES[avatarSrc] : null;
    const color = personColor(person);
    const dimension = AVATAR_DIMENSIONS[size] || 48;
    const style = showImage
        ? { background: 'transparent' }
        : (presetStyle || { background: color });

    return (
        <div
            className={`avatar ${size}`.trim()}
            style={style}
            aria-hidden="true"
        >
            {showImage ? (
                <img
                    src={avatarSrc}
                    alt=""
                    width={dimension}
                    height={dimension}
                    className="avatar-img"
                    onError={function () { setFailedSrc(avatarSrc); }}
                    loading="lazy"
                />
            ) : (
                initials(name)
            )}
        </div>
    );
}
