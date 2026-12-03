import { STATUSES } from '../../utils/presentation.js';

export function countByStatus(records) {
    const counts = {};
    for (const status of STATUSES) {
        counts[status] = 0;
    }
    for (const record of records) {
        if (Object.prototype.hasOwnProperty.call(counts, record.status)) {
            counts[record.status] += 1;
        }
    }
    return counts;
}
