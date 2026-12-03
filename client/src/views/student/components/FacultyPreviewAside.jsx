import { Link } from 'react-router-dom';
import Avatar from '../../../components/Avatar.jsx';
import { formatSlotLocation, modeLabel } from '../../../utils/presentation.js';
import { fmtLong, fmtRange, fmtShort } from '../../../utils/format.js';

function CalendarSelectionBar({ selFaculty, selSlot, onward, previewRef, conflict, canConsult }) {
    let slotSuffix = '';
    let slotDetail = 'No open consultation times at the moment.';
    if (selSlot) {
        slotSuffix = ` · ${fmtShort(selSlot.date)} · ${fmtRange(selSlot.start, selSlot.end)}`;
        slotDetail = `${modeLabel(selSlot)} · ${formatSlotLocation(selSlot)}`;
    }

    return (
        <aside className="selected-slot-summary" ref={previewRef} aria-label="Selected consultation time">
            <div>
                <strong>
                    {selFaculty.name}
                    {slotSuffix}
                </strong>
                <p>{slotDetail}</p>
                {conflict && (
                    <p className="class-conflict-note" role="status">
                        Overlaps with your {conflict.courseCode} ({conflict.section}) class ({fmtRange(conflict.start, conflict.end)}).
                    </p>
                )}
            </div>
            {canContinueToRequest(selSlot, conflict, canConsult) && (
                <Link
                    className="btn primary"
                    aria-label="Continue to request consultation"
                    to={`/student/request?slot=${selSlot.id}`}
                    state={onward}
                >
                    Continue →
                </Link>
            )}
            {selSlot && conflict && (
                <span className="badge class-conflict-badge">Class conflict</span>
            )}
            <Link to={`/student/faculty/${selFaculty.id}`} state={onward}>View full profile →</Link>
        </aside>
    );
}

function canContinueToRequest(selSlot, conflict, canConsult) {
    if (!selSlot) {
        return false;
    }
    if (conflict) {
        return false;
    }
    return Boolean(canConsult);
}

export default function FacultyPreviewAside({
    view,
    selFaculty,
    selSlot,
    options,
    onward,
    previewRef,
    findClassConflict,
    canConsult = true,
    onPickSlot,
}) {
    if (!selFaculty) {
        return null;
    }

    let selConflict = null;
    if (selSlot && typeof findClassConflict === 'function') {
        selConflict = findClassConflict(selSlot);
    }

    if (view === 'calendar') {
        return (
            <CalendarSelectionBar
                selFaculty={selFaculty}
                selSlot={selSlot}
                onward={onward}
                previewRef={previewRef}
                conflict={selConflict}
                canConsult={canConsult}
            />
        );
    }

    const subjectsText = (selFaculty.subjects || []).join(' · ');
    const coursesText = (selFaculty.courses || []).join(' and ');
    let specialties = [];
    if (Array.isArray(selFaculty.specialties)) {
        specialties = selFaculty.specialties;
    }
    let otherSlots = [];
    if (selSlot) {
        otherSlots = options.filter(function (s) { return s.id !== selSlot.id; }).slice(0, 4);
    }

    return (
        <aside className="card preview" aria-label="Faculty profile" ref={previewRef}>
            <div className="eyebrow">Faculty profile</div>
            <div className="head">
                <Avatar person={selFaculty} size="lg" />
                <div>
                    <h3>
                        {selFaculty.name}
                        {selFaculty.pronouns && (
                            <span className="profile-pronouns" style={{ marginLeft: 6, fontSize: 11 }}>
                                {selFaculty.pronouns}
                            </span>
                        )}
                    </h3>
                    {selFaculty.rank && <div className="muted small">{selFaculty.rank}</div>}
                    {selFaculty.department && <strong>{selFaculty.department}</strong>}
                </div>
            </div>
            {selFaculty.motto && (
                <p className="profile-quote" style={{ fontSize: 12, padding: '8px 12px', margin: '10px 0' }}>
                    “{selFaculty.motto}”
                </p>
            )}
            {(subjectsText || coursesText) && (
                <p className="muted" style={{ margin: '8px 0' }}>
                    {subjectsText}
                    {subjectsText && coursesText && <br />}
                    {coursesText}
                </p>
            )}
            {specialties.length > 0 && (
                <div className="profile-tags" style={{ marginBottom: 10 }}>
                    {specialties.slice(0, 3).map(function (spec) {
                        return (
                            <span
                                key={spec}
                                className="profile-tag highlight"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                            >
                                {spec}
                            </span>
                        );
                    })}
                </div>
            )}
            {selFaculty.consultationTip && (
                <div className="profile-tip" style={{ padding: '8px 10px', fontSize: 12, marginBottom: 12 }}>
                    <span className="profile-tip-icon" style={{ fontSize: 13 }} aria-hidden="true">💡</span>
                    <div><strong>Tip:</strong> {selFaculty.consultationTip}</div>
                </div>
            )}
            <hr className="divider" />
            {renderSlotPreview({
                selSlot: selSlot,
                selConflict: selConflict,
                canConsult: canConsult,
                selFaculty: selFaculty,
                onward: onward,
                otherSlots: otherSlots,
                findClassConflict: findClassConflict,
                onPickSlot: onPickSlot,
            })}
            <hr className="divider" />
            <p className="muted small">
                Pending requests reserve the selected slot until the faculty responds.
            </p>
            <p style={{ marginTop: 10 }}>
                <Link to={`/student/faculty/${selFaculty.id}`} state={onward}>View full profile →</Link>
            </p>
        </aside>
    );
}

function renderSlotPreview({
    selSlot,
    selConflict,
    canConsult,
    selFaculty,
    onward,
    otherSlots,
    findClassConflict,
    onPickSlot,
}) {
    if (!selSlot) {
        let emptyMessage = 'Only students enrolled in this faculty member’s courses can request a consultation.';
        if (canConsult || selFaculty.offersGeneralConsultations === true) {
            emptyMessage = 'No open consultation times at the moment.';
        }
        return <div className="notice warn">{emptyMessage}</div>;
    }

    let badgeClass = 'badge';
    let badgeText = 'Available';
    if (selConflict) {
        badgeClass = 'badge class-conflict-badge';
        badgeText = `Class conflict · ${selConflict.courseCode} ${selConflict.section}`;
    }

    let actionBlock;
    if (selConflict) {
        actionBlock = (
            <p className="class-conflict-note" role="status" style={{ marginBottom: 12 }}>
                Overlaps with your {selConflict.courseCode} ({selConflict.section}) class ({fmtRange(selConflict.start, selConflict.end)}). Pick another time below.
            </p>
        );
    } else if (canConsult) {
        actionBlock = (
            <Link
                className="btn primary block"
                to={`/student/request?slot=${selSlot.id}`}
                state={onward}
            >
                Request consultation →
            </Link>
        );
    } else {
        let restrictedMessage = 'Only students enrolled in this faculty member’s courses can request a consultation.';
        if (selFaculty.offersGeneralConsultations === true) {
            restrictedMessage = 'This faculty member accepts general consultation requests. Choose a time from the calendar.';
        }
        actionBlock = <p className="notice" role="status">{restrictedMessage}</p>;
    }

    return (
        <>
            <span className={badgeClass}>{badgeText}</span>
            <div className="when-big">{fmtLong(selSlot.date)}</div>
            <div className="time-big">{fmtRange(selSlot.start, selSlot.end)}</div>
            <p className="muted" style={{ marginBottom: 16 }}>
                {modeLabel(selSlot)} · 30 minutes<br />{formatSlotLocation(selSlot)}
            </p>
            {actionBlock}
            <div style={{ marginTop: 18 }}>
                <strong>Other available times</strong>
                <ul>
                    {otherSlots.map(function (s) {
                        let c = null;
                        if (typeof findClassConflict === 'function') {
                            c = findClassConflict(s);
                        }
                        let conflictSuffix = '';
                        if (c) {
                            conflictSuffix = ` (Conflicts with ${c.courseCode})`;
                        }
                        return (
                            <li key={s.id}>
                                <button type="button" onClick={function () { onPickSlot(s); }}>
                                    {fmtShort(s.date)} · {fmtRange(s.start, s.end)}
                                    {conflictSuffix}
                                </button>
                            </li>
                        );
                    })}
                    {otherSlots.length === 0 && (
                        <li className="muted small">No other times right now.</li>
                    )}
                </ul>
            </div>
        </>
    );
}
