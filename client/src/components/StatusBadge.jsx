import { cap } from '../utils/format.js';

export default function StatusBadge({ status }) {
    const safeStatus = status || 'unknown';
    return <span className={`badge ${safeStatus}`}>{cap(safeStatus)}</span>;
}
