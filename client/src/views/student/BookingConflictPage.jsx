import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppointmentData, useFacultyDirectory, useStudentWorkspace } from '../../hooks/useApp.js';
import PageHead from '../../components/PageHead.jsx';
import { fmtLong, fmtRange } from '../../utils/format.js';
import { isSafeRecordId } from '../../utils/validation.js';

export default function BookingConflictPage() {
    const [params] = useSearchParams();
    const { state } = useLocation();
    const { getSlot } = useAppointmentData();
    const { getFaculty } = useFacultyDirectory();
    const { recommendedSlotsFor, setSelection } = useStudentWorkspace();
    const navigate = useNavigate();
    const rawSlotId = params.get('slot') || '';
    let safeSlotId = null;
    if (isSafeRecordId(rawSlotId)) {
        safeSlotId = rawSlotId;
    }
    const slot = getSlot(safeSlotId);
    let f = null;
    if (slot) {
        f = getFaculty(slot.facultyId);
    }
    let others = [];
    if (slot && f) {
        others = recommendedSlotsFor(f.id)
            .filter(function (s) {
                return s.id !== slot.id;
            })
            .slice(0, 3);
    }

    function handleChooseTime() {
        let query = '';
        if (f) {
            setSelection({ facultyId: f.id, slotId: (others[0] && others[0].id) || null });
            query = `?faculty=${f.id}`;
        }
        navigate(`/student/faculty/calendar${query}`, { state: state });
    }

    let headingText = 'The requested slot is no longer available';
    let bodyText = 'The slot may have been booked or removed. Browse the faculty calendar to choose an open time.';
    if (slot && f) {
        headingText = `${f.name} · ${fmtLong(slot.date)} · ${fmtRange(slot.start, slot.end)}`;
        bodyText = 'Choose another available time to submit your request.';
    }

    return (
        <>
            <PageHead
                title="That time is no longer available"
                subtitle="The slot may have been booked or removed before your request was submitted."
            />
            <div className="card">
                <span className="badge pending">Slot unavailable</span>
                <h2 style={{ fontSize: 26, margin: '14px 0 6px' }}>
                    {headingText}
                </h2>
                <p className="muted" style={{ marginBottom: 18 }}>
                    {bodyText}
                </p>
                {f && others.length > 0 && (
                    <>
                        <strong>Other times with {f.name}</strong>
                        <div className="btn-row" style={{ marginTop: 10 }}>
                            {others.map(function (s) {
                                return (
                                    <Link key={s.id} className="btn sm" to={`/student/request?slot=${s.id}`} state={state}>
                                        {fmtLong(s.date)} · {fmtRange(s.start, s.end)}
                                    </Link>
                                );
                            })}
                        </div>
                    </>
                )}
                <div className="btn-row">
                    <button type="button" className="btn primary" onClick={handleChooseTime}>Choose another time</button>
                    <Link className="btn" to="/student">Back to overview</Link>
                </div>
            </div>
        </>
    );
}
