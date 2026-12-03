import Avatar from '../../../components/Avatar.jsx';
import { formatSlotLocation } from '../../../utils/presentation.js';
import { fmtShort, fmtTime } from '../../../utils/format.js';

export default function FacultyDirectoryList({
    results,
    selFaculty,
    availableSlotsFor,
    canBookFaculty,
    onPickFaculty,
}) {
    return (
        <>
            <div className="list-head">
                <span>Faculty</span>
                <span>Next available</span>
            </div>
            {results.map(function (f) {
                const canConsult = canBookFaculty(f);
                let next = null;
                if (canConsult) {
                    next = availableSlotsFor(f.id)[0];
                }
                const selected = Boolean(selFaculty && selFaculty.id === f.id);
                let specialties = [];
                if (Array.isArray(f.specialties)) {
                    specialties = f.specialties;
                }
                let accessLabel = 'Course students only';
                if (f.offersGeneralConsultations === true) {
                    accessLabel = 'Open to all students';
                } else if (canConsult) {
                    accessLabel = 'Your course faculty';
                }
                let rowClass = 'row faculty-result ';
                if (selected) {
                    rowClass = 'row faculty-result selected';
                }
                let availabilityContent;
                if (next) {
                    availabilityContent = (
                        <>
                            <strong>{fmtShort(next.date)} · {fmtTime(next.start)}</strong>
                            <span className="muted small">
                                {formatSlotLocation(next)}
                            </span>
                        </>
                    );
                } else {
                    let emptyLabel = 'Course access required';
                    if (canConsult) {
                        emptyLabel = 'No open times';
                    }
                    availabilityContent = <span className="muted small">{emptyLabel}</span>;
                }
                return (
                    <button
                        key={f.id}
                        type="button"
                        className={rowClass}
                        onClick={function () { onPickFaculty(f); }}
                        aria-pressed={selected}
                    >
                        <span className="who faculty-result__who">
                            <Avatar person={f} />
                            <span className="faculty-result__details">
                                <strong className="faculty-result__name">
                                    <span className="faculty-result__name-text">{f.name}</span>
                                    {f.pronouns && (
                                        <span className="profile-pronouns faculty-result__pronouns">
                                            {f.pronouns}
                                        </span>
                                    )}
                                </strong>
                                <span className="muted small faculty-result__department">{f.department}</span>
                                <span className="profile-tag faculty-result__access">
                                    {accessLabel}
                                </span>
                                {specialties.length > 0 && (
                                    <span
                                        className="muted small faculty-result__specialties"
                                    >
                                        {specialties.slice(0, 2).join(' · ')}
                                    </span>
                                )}
                            </span>
                        </span>
                        <span className="when faculty-result__when">
                            {availabilityContent}
                        </span>
                    </button>
                );
            })}
            <div className="notice" style={{ marginTop: 4 }}>
                Choose a faculty member to see their consultation details.
                <div className="muted small" style={{ marginTop: 8 }}>
                    Slots are checked again when you submit.
                </div>
            </div>
        </>
    );
}
