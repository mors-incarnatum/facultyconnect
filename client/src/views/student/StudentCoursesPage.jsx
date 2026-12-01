import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuthState, useFacultyDirectory, useStudentWorkspace } from '../../hooks/useApp.js';
import Avatar from '../../components/Avatar.jsx';
import PageHead from '../../components/PageHead.jsx';
import StatusState from '../../components/StatusState.jsx';
import { formatSectionSchedule } from '../../utils/enrollment.js';

export default function StudentCoursesPage() {
    const { user } = useAuthState();
    const { studentEnrolledSections } = useStudentWorkspace();
    const { getFaculty } = useFacultyDirectory();
    const sections = useMemo(function () {
        return (studentEnrolledSections || []).slice().sort(function (a, b) {
            return (a.courseCode + a.section).localeCompare(b.courseCode + b.section);
        });
    }, [studentEnrolledSections]);

    const facultyRows = useMemo(function () {
        const seen = new Set();
        return sections.reduce(function (rows, section) {
            if (seen.has(section.facultyId)) {
                return rows;
            }
            seen.add(section.facultyId);
            const faculty = getFaculty(section.facultyId);
            if (faculty) {
                rows.push({
                    faculty: faculty,
                    sections: sections.filter(function (item) { return item.facultyId === faculty.id; }),
                });
            }
            return rows;
        }, []);
    }, [sections, getFaculty]);

    return (
        <>
            <PageHead
                title="My enrolled courses"
                subtitle="Your course sections and class schedules are set by the university enrollment record for this term."
            />
            <section className="card">
                <div className="section-heading-row">
                    <div>
                        <h2>{user?.enrolledTerm || 'Current term'}</h2>
                        <p className="muted small">{user?.program || 'Student'}{user?.yearLevel ? ` · ${user.yearLevel}` : ''}</p>
                    </div>
                    <span className="profile-tag">{sections.length} enrolled {sections.length === 1 ? 'course' : 'courses'}</span>
                </div>
                {sections.length ? (
                    <div className="table-scroll">
                        <table className="table enrolled-schedule-table">
                            <thead><tr><th>Course</th><th>Section</th><th>Meeting days, times, and locations</th><th>Faculty</th></tr></thead>
                            <tbody>
                                {sections.map(function (section) {
                                    const faculty = getFaculty(section.facultyId);
                                    return (
                                        <tr key={section.id}>
                                            <td><strong>{section.courseCode}</strong><div className="muted small">{section.courseName}</div></td>
                                            <td>{section.section}</td>
                                            <td>{formatSectionSchedule(section)}</td>
                                            <td>{faculty?.name || 'Faculty assignment pending'}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <StatusState
                        layout="inline"
                        tone="empty"
                        icon="book"
                        title="No term schedule is available yet"
                        description="Your university enrollment record is not available yet. Enrollment is managed by the university; contact the school’s roster administrator to have the current term roster provisioned."
                    />
                )}
            </section>

            <section className="card" style={{ marginTop: 20 }}>
                <h2>Faculty for your enrolled courses</h2>
                {!facultyRows.length ? <p className="muted">Faculty mappings will appear when the term enrollment record is available. Contact the school’s roster administrator if the institutional roster needs updating; this page cannot edit enrollment.</p> : (
                    <div className="mapped-faculty-list">
                        {facultyRows.map(function (row) {
                            return (
                                <div className="mapped-faculty-card" key={row.faculty.id}>
                                    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                        <Avatar person={row.faculty} size="sm" />
                                        <div><strong>{row.faculty.name}</strong><div className="muted small">{row.faculty.department}</div></div>
                                    </div>
                                    <ul className="mapped-section-pills">
                                        {row.sections.map(function (section) { return <li key={section.id}><strong>{section.courseCode} ({section.section})</strong></li>; })}
                                    </ul>
                                </div>
                            );
                        })}
                    </div>
                )}
                <div className="btn-row" style={{ marginTop: 16 }}>
                    <Link className="btn primary" to="/student/faculty">Find my faculty →</Link>
                </div>
            </section>
        </>
    );
}
