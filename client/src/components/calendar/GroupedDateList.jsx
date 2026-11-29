import { fmtLong } from '../../utils/format.js';
import { formatSlotLocation } from '../../utils/presentation.js';
import SlotPillList from './SlotPillList.jsx';

export default function GroupedDateList({ dates, facultyName, pickedSlotId, onPick }) {
    return dates.map(function ({ date, slots: dateSlots }) {
        const firstSlot = dateSlots[0];
        const locationText = formatSlotLocation(firstSlot);
        return (
            <div className="agenda-date-row" key={date}>
                <div className="agenda-date-row-head">
                    <span className="agenda-date-row-title">{fmtLong(date)}</span>
                    <span className="muted small">{locationText}</span>
                </div>
                <div className="agenda-pills-wrap" style={{ marginTop: 6, paddingTop: 0, borderTop: 'none' }}>
                    <SlotPillList
                        slots={dateSlots}
                        facultyName={facultyName}
                        pickedSlotId={pickedSlotId}
                        onPick={onPick}
                    />
                </div>
            </div>
        );
    });
}
