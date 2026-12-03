import { intervalsOf } from '../../../utils/presentation.js';

const SCHEDULE_GROUPS = [
    { id: 'MH', title: 'MH · Monday & Thursday', days: ['Monday', 'Thursday'] },
    { id: 'TF', title: 'TF · Tuesday & Friday', days: ['Tuesday', 'Friday'] },
    { id: 'W', title: 'W · Wednesday', days: ['Wednesday'] },
];

function groupCampuses(items) {
    const campuses = new Set();
    items.forEach(function ({ row }) {
        if (!row.enabled) return;
        intervalsOf(row).forEach(function (interval) {
            if (interval.campus) campuses.add(interval.campus);
        });
    });
    return Array.from(campuses).join(' / ');
}

export function groupWeeklyScheduleRows(rows) {
    const dayIndexByName = new Map();
    rows.forEach(function (row, index) { dayIndexByName.set(row.day, index); });
    return SCHEDULE_GROUPS.map(function (group) {
        const items = group.days
            .filter(function (day) { return dayIndexByName.has(day); })
            .map(function (day) {
                const dayIndex = dayIndexByName.get(day);
                return { row: rows[dayIndex], dayIndex };
            });
        return Object.assign({}, group, { items, campuses: groupCampuses(items) });
    }).filter(function (group) { return group.items.length > 0; });
}
