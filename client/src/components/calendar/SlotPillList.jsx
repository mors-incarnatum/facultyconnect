import { fmtRange } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import { useStudentWorkspace } from '../../hooks/useApp.js';

export default function SlotPillList({ slots, facultyName, pickedSlotId, onPick }) {
    const { findClassConflict } = useStudentWorkspace();
    return slots.map(function (slot) {
        const isSelected = slot.id === pickedSlotId;
        let conflict = null;
        if (typeof findClassConflict === 'function') {
            conflict = findClassConflict(slot);
        }
        const classParts = ['agenda-time-pill'];
        if (isSelected) {
            classParts.push('selected');
        }
        if (conflict) {
            classParts.push('class-conflict');
        }
        let conflictAria = '';
        let conflictTitle = '';
        if (conflict) {
            conflictAria = ` (conflicts with ${conflict.courseCode} ${conflict.section})`;
            conflictTitle = ` · Overlaps with ${conflict.courseCode} ${conflict.section}`;
        }
        let locationTitle = formatSlotLocation(slot);
        let modeBadge = null;
        if (slot.mode === 'online') {
            locationTitle = 'Online';
            modeBadge = <span className="pill-mode">· Online</span>;
        } else if (slot.campus) {
            modeBadge = <span className="pill-mode">· {slot.campus}</span>;
        }
        return (
            <button
                key={slot.id}
                type="button"
                className={classParts.join(' ')}
                aria-pressed={isSelected}
                aria-label={`Choose ${fmtRange(slot.start, slot.end)} with ${facultyName}${conflictAria}`}
                title={`${fmtRange(slot.start, slot.end)} · ${locationTitle}${conflictTitle}`}
                onClick={function () { onPick([slot]); }}
            >
                {isSelected && <span aria-hidden="true">✓ </span>}
                {fmtRange(slot.start, slot.end)}
                {modeBadge}
                {conflict && <span className="pill-conflict">· Class conflict ({conflict.courseCode})</span>}
            </button>
        );
    });
}
