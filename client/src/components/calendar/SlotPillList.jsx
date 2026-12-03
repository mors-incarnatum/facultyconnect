import { fmtRange } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import { useStudentWorkspace } from '../../hooks/useApp.js';

export default function SlotPillList({ slots, facultyName, pickedSlotId, onPick }) {
    const { findClassConflict } = useStudentWorkspace();
    return slots.map(function (slot) {
        const isSelected = slot.id === pickedSlotId;
        const conflict = typeof findClassConflict === 'function'
            ? findClassConflict(slot)
            : null;
        return (
            <button
                key={slot.id}
                type="button"
                className={`agenda-time-pill ${isSelected
                    ? 'selected'
                    : ''} ${conflict
                    ? 'class-conflict'
                    : ''}`.trim()}
                aria-pressed={isSelected}
                aria-label={`Choose ${fmtRange(slot.start, slot.end)} with ${facultyName}${conflict
                    ? ` (conflicts with ${conflict.courseCode} ${conflict.section})`
                    : ''}`}
                title={`${fmtRange(slot.start, slot.end)} · ${slot.mode === 'online'
                    ? 'Online'
                    : formatSlotLocation(slot)}${conflict
                    ? ` · Overlaps with ${conflict.courseCode} ${conflict.section}`
                    : ''}`}
                onClick={function () { onPick([slot]); }}
            >
                {isSelected && <span aria-hidden="true">✓ </span>}
                {fmtRange(slot.start, slot.end)}
                {slot.mode === 'online'
                    ? (
                    <span className="pill-mode">· Online</span>
                )
                    : slot.campus
                        ? (
                    <span className="pill-mode">· {slot.campus}</span>
                )
                        : null}
                {conflict && <span className="pill-conflict">· Class conflict ({conflict.courseCode})</span>}
            </button>
        );
    });
}
