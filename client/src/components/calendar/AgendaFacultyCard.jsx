import Avatar from '../Avatar.jsx';
import GroupedDateList from './GroupedDateList.jsx';
import SlotPillList from './SlotPillList.jsx';

export default function AgendaFacultyCard({
    faculty,
    subtitle,
    variant = 'day',
    slots = [],
    dates = [],
    pillsLabel = 'Available times:',
    pickedSlotId,
    onPick,
}) {
    const safeName = faculty?.name || 'Faculty';
    const isGrouped = variant === 'grouped';

    return (
        <article className={isGrouped
            ? 'agenda-grouped-card'
            : 'agenda-faculty-card'}>
            <div className={isGrouped
                ? 'agenda-grouped-head'
                : 'agenda-faculty-top'}>
                <Avatar person={faculty} size="md" />
                <div className="agenda-faculty-details">
                    <div className="agenda-faculty-name-wrap">
                        <strong>{safeName}</strong>
                        {faculty?.pronouns && (
                            <span className="profile-pronouns">{faculty.pronouns}</span>
                        )}
                    </div>
                    <div className="agenda-faculty-sub">{subtitle}</div>
                </div>
            </div>

            {isGrouped
                ? (
                <GroupedDateList
                    dates={dates}
                    facultyName={safeName}
                    pickedSlotId={pickedSlotId}
                    onPick={onPick}
                />
            )
                : (
                <div className="agenda-pills-wrap" role="group" aria-label={`Available times for ${safeName}`}>
                    <div className="agenda-pill-label">{pillsLabel}</div>
                    <SlotPillList
                        slots={slots}
                        facultyName={safeName}
                        pickedSlotId={pickedSlotId}
                        onPick={onPick}
                    />
                </div>
            )}
        </article>
    );
}
