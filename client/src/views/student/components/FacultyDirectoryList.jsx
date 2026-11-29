import Avatar from '../../../components/Avatar.jsx';
import { formatSlotLocation } from '../../../utils/presentation.js';
import { fmtShort, fmtTime } from '../../../utils/format.js';

export default function FacultyDirectoryList({
    results,
    selFaculty,
    availableSlotsFor,
    onPickFaculty,
}) {
    return (
        <>
            <div className="list-head">
                <span>Faculty</span>
                <span>Next available</span>
            </div>
            {results.map(function (f) {
                const next = availableSlotsFor(f.id)[0];
                const selected = Boolean(selFaculty && selFaculty.id === f.id);
                const specialties = Array.isArray(f.specialties) ? f.specialties : [];
                return (
                    <button
                        key={f.id}
                        type="button"
                        className={`row ${selected ? 'selected' : ''}`}
                        onClick={function () { onPickFaculty(f); }}
                        aria-pressed={selected}
                    >
                        <span className="who">
                            <Avatar person={f} />
                            <span style={{ minWidth: 0 }}>
                                <strong>
                                    {f.name}
                                    {f.pronouns && (
                                        <span className="profile-pronouns" style={{ marginLeft: 6 }}>
                                            {f.pronouns}
                                        </span>
                                    )}
                                </strong>
                                <span className="muted small">{f.department}</span>
                                {specialties.length > 0 && (
                                    <span
                                        className="muted small"
                                        style={{
                                            display: 'block',
                                            fontSize: 11,
                                            opacity: 0.85,
                                            whiteSpace: 'nowrap',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                        }}
                                    >
                                        {specialties.slice(0, 2).join(' · ')}
                                    </span>
                                )}
                            </span>
                        </span>
                        <span className="when">
                            {next ? (
                                <>
                                    <strong>{fmtShort(next.date)} · {fmtTime(next.start)}</strong>
                                    <span className="muted small">
                                        {formatSlotLocation(next)}
                                    </span>
                                </>
                            ) : (
                                <span className="muted small">No open times</span>
                            )}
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
