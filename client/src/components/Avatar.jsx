import { useState } from 'react';
import { initials } from '../utils/format.js';
import { personColor } from '../utils/presentation.js';

const AVATAR_DIMENSIONS = {
    sm: 36,
    lg: 64,
    xl: 96,
};

export default function Avatar({ person, size = '' }) {
    const [failedSrc, setFailedSrc] = useState('');
    const name = person?.name || '';
    const avatarSrc = person?.avatar || person?.photo || '';
    const imgFailed = Boolean(avatarSrc) && failedSrc === avatarSrc;
    const showImage = Boolean(avatarSrc) && !imgFailed;
    const color = personColor(person);
    const dimension = AVATAR_DIMENSIONS[size] || 48;

    return (
        <div
            className={`avatar ${size}`.trim()}
            style={{ background: showImage ? 'transparent' : color }}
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
