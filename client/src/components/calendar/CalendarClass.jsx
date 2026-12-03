import { fmtRange } from '../../utils/format.js';

export default function CalendarClass({ section, meeting }) {
    let location = [meeting.room, meeting.campus].filter(Boolean).join(' · ');
    if (meeting.mode === 'online') {
        location = 'Online';
    }

    return (
        <div className="calendar-class">
            <span className="calendar-class-label">Enrolled class</span>
            <strong>{[section.courseCode, section.section].filter(Boolean).join(' · ') || section.courseName}</strong>
            <span>{fmtRange(meeting.start, meeting.end)}</span>
            {location && <span>{location}</span>}
        </div>
    );
}
