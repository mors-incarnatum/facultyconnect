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

    let cardClass = 'agenda-faculty-card';
    let headClass = 'agenda-faculty-top';
    let bodyContent = (
        <div className="agenda-pills-wrap" role="group" aria-label={`Available times for ${safeName}`}>
            <div className="agenda-pill-label">{pillsLabel}</div>
            <SlotPillList
                slots={slots}
                facultyName={safeName}
                pickedSlotId={pickedSlotId}
                onPick={onPick}
            />
        </div>
    );
    if (isGrouped) {
        cardClass = 'agenda-grouped-card';
        headClass = 'agenda-grouped-head';
        bodyContent = (
            <GroupedDateList
                dates={dates}
                facultyName={safeName}
                pickedSlotId={pickedSlotId}
                onPick={onPick}
            />
        );
    }

    return (
        <article className={cardClass}>
            <div className={headClass}>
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

            {bodyContent}
        </article>
    );
}
