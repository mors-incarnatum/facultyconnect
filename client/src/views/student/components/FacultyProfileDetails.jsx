import Avatar from '../../../components/Avatar.jsx';

export default function FacultyProfileDetails({ faculty }) {
    const f = faculty;
    const deptLine = [f.department, f.email].filter(Boolean).join(' · ');
    let specialties = [];
    if (Array.isArray(f.specialties)) {
        specialties = f.specialties;
    }
    let subjects = [];
    if (Array.isArray(f.subjects)) {
        subjects = f.subjects;
    }
    let courses = [];
    if (Array.isArray(f.courses)) {
        courses = f.courses;
    }
    let consultationNotice = 'Consultations are available to students currently enrolled in this faculty member’s courses.';
    if (f.offersGeneralConsultations === true) {
        consultationNotice = 'Accepts consultation requests from students outside current courses.';
    }
    let subjectsText = '—';
    if (subjects.length) {
        subjectsText = subjects.join(', ');
    }
    let coursesContent = '—';
    if (courses.length) {
        coursesContent = courses.map(function (c) {
            return <span key={c} className="profile-tag">{c}</span>;
        });
    }

    return (
        <div className="card profile-card">
            <div className="profile-header">
                <Avatar person={f} size="xl" />
                <div className="profile-header-info">
                    <h2 className="profile-name">
                        {f.name}
                        {f.pronouns && <span className="profile-pronouns">{f.pronouns}</span>}
                    </h2>
                    {f.rank && <div className="profile-rank">{f.rank}</div>}
                    {deptLine && <div className="profile-dept">{deptLine}</div>}
                    {f.office && <div className="muted small">Office: {f.office}</div>}
                </div>
            </div>

            {f.motto && (
                <blockquote className="profile-quote">
                    “{f.motto}”
                </blockquote>
            )}

            {f.bio && (
                <div>
                    <h3 className="profile-section-title">About</h3>
                    <p style={{ lineHeight: 1.6, margin: 0 }}>{f.bio}</p>
                </div>
            )}

            {specialties.length > 0 && (
                <div>
                    <h3 className="profile-section-title">Specialties &amp; Research Interests</h3>
                    <div className="profile-tags">
                        {specialties.map(function (spec) {
                            return (
                                <span key={spec} className="profile-tag highlight">{spec}</span>
                            );
                        })}
                    </div>
                </div>
            )}

            {f.consultationTip && (
                <div className="profile-tip">
                    <span className="profile-tip-icon" aria-hidden="true">💡</span>
                    <div>
                        <strong>How to prepare for our consultation:</strong>
                        <div>{f.consultationTip}</div>
                    </div>
                </div>
            )}

            {f.consultationStyle && (
                <div>
                    <h3 className="profile-section-title">Consultation Style</h3>
                    <p className="muted" style={{ margin: 0, fontSize: 14 }}>{f.consultationStyle}</p>
                </div>
            )}

            <div className="notice" role="status">
                {consultationNotice}
            </div>

            <hr className="divider" style={{ margin: '4px 0' }} />

            <dl className="kv">
                {f.education && (
                    <>
                        <dt>Education</dt>
                        <dd>{f.education}</dd>
                    </>
                )}
                <dt>Department</dt>
                <dd>{f.department || '—'}</dd>
                <dt>Subjects</dt>
                <dd>{subjectsText}</dd>
                <dt>Courses</dt>
                <dd>
                    <div className="profile-tags" style={{ marginTop: 2 }}>
                        {coursesContent}
                    </div>
                </dd>
                <dt>Office</dt>
                <dd>
                    {f.office || '—'}
                    {f.campus && <span className="profile-tag" style={{ marginLeft: 8 }}>{f.campus}</span>}
                </dd>
            </dl>
        </div>
    );
}
