import { Link } from 'react-router-dom';
import Avatar from '../../components/Avatar.jsx';
import { fmtLong, fmtRange } from '../../utils/format.js';
import { formatSlotLocation, modeLabel } from '../../utils/presentation.js';

export default function RequestPreview({ faculty, slot, facultyMeta, changeTime, draftState }) {
    return (
        <aside className="card preview request-preview">
            <div className="eyebrow">Your selected time</div>
            <div style={{ margin: '14px 0' }}><Avatar person={faculty} size="lg" /></div>
            <h3 style={{ fontSize: 24, margin: '0 0 4px' }}>{faculty.name}</h3>
            {faculty.pronouns && <p className="muted small">{faculty.pronouns}</p>}
            {facultyMeta && <p className="muted" style={{ margin: '2px 0 10px' }}>{facultyMeta}</p>}
            {faculty.consultationTip && (
                <div className="profile-tip" style={{ margin: '10px 0', fontSize: 12, padding: '8px 10px' }}>
                    <div><strong>Prep tip:</strong> {faculty.consultationTip}</div>
                </div>
            )}
            <hr className="divider" />
            <div className="when-big" style={{ marginTop: 0 }}>{fmtLong(slot.date)}</div>
            <div className="time-big">{fmtRange(slot.start, slot.end)}</div>
            <p className="muted" style={{ marginBottom: 16 }}>
                {modeLabel(slot)} · 30 minutes<br />{formatSlotLocation(slot)}
            </p>
            <Link className="btn block" to={changeTime} state={draftState}>Change time</Link>
        </aside>
    );
}
