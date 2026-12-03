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
    return {
        isStudent: role === 'student',
        heading: role === 'student' ? 'Your enrollment' : 'Your teaching load',
        totalCount,
        isPanelVisible: !collapsible || panelOpen || editingIndex !== null || totalCount === 0,
        scheduleError: validateClassRows(classes),
        intervalConflicts: getClassIntervalConflicts(draft, classes, editingIndex),
    };
}
