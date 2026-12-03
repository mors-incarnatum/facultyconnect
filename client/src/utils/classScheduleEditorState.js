import { validateClassRows } from '../../../shared/classSchedulePolicy.mjs';
import { getClassIntervalConflicts } from './classScheduleDraft.js';

export function getClassScheduleEditorState({
    role,
    classes,
    collapsible,
    panelOpen,
    editingIndex,
    draft,
}) {
    const totalCount = classes.length;
    let heading = 'Your teaching load';
    if (role === 'student') {
        heading = 'Your enrollment';
    }
    return {
        isStudent: role === 'student',
        heading,
        totalCount,
        isPanelVisible: !collapsible || panelOpen || editingIndex !== null || totalCount === 0,
        scheduleError: validateClassRows(classes),
        intervalConflicts: getClassIntervalConflicts(draft, classes, editingIndex),
    };
}
