import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../hooks/useApp.js';
import PageHead from '../../components/PageHead.jsx';
import Field from '../../components/Field.jsx';
import Avatar from '../../components/Avatar.jsx';
import { SEMESTER } from '../../utils/presentation.js';
import { formatSectionSchedule } from '../../utils/enrollment.js';

export default function StudentCoursesPage() {
    const {
        user,
        courseSections,
        getFaculty,
        saveStudentCourses,
        setFeedback,
    } = useApp();

    const availableTerms = useMemo(function () {
        const terms = Array.from(new Set(courseSections.map(function (s) { return s.term; }).filter(Boolean)));
        if (!terms.includes(SEMESTER)) {
            terms.unshift(SEMESTER);
        }
        return terms;
    }, [courseSections]);

    const [term, setTerm] = useState(function () {
        return (user && user.enrolledTerm) || SEMESTER;
    });
    const [selectedIds, setSelectedIds] = useState(function () {
        return (user && Array.isArray(user.enrolledSectionIds)) ? user.enrolledSectionIds : [];
    });
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(function () {
        if (user) {
            setTerm(user.enrolledTerm || SEMESTER);
            setSelectedIds(Array.isArray(user.enrolledSectionIds) ? user.enrolledSectionIds : []);
        }
    }, [user]);

    const termSections = useMemo(function () {
        return courseSections
            .filter(function (sec) { return sec.term === term; })
            .sort(function (a, b) {
                return (a.courseCode + a.section).localeCompare(b.courseCode + b.section);
            });
    }, [courseSections, term]);

    const filteredSections = useMemo(function () {
        const q = search.trim().toLowerCase();
        if (!q) {
            return termSections;
        }
        return termSections.filter(function (sec) {
            const fac = getFaculty(sec.facultyId);
            const haystack = [sec.courseCode, sec.courseTitle, sec.section, fac ? fac.name : '', sec.campus, sec.room]
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [termSections, search, getFaculty]);

    const selectedSet = useMemo(function () {
        return new Set(selectedIds);
    }, [selectedIds]);

    const selectedSections = useMemo(function () {
        return termSections.filter(function (sec) { return selectedSet.has(sec.id); });
    }, [termSections, selectedSet]);

    const mappedFaculty = useMemo(function () {
        const seen = new Set();
        const list = [];
        for (const sec of selectedSections) {
            if (!seen.has(sec.facultyId)) {
                seen.add(sec.facultyId);
                const fac = getFaculty(sec.facultyId);
                if (fac) {
                    list.push({
                        faculty: fac,
                        sections: selectedSections.filter(function (s) { return s.facultyId === fac.id; }),
                    });
                }
            }
        }
        return list;
    }, [selectedSections, getFaculty]);

    const isDirty = useMemo(function () {
        const savedTerm = (user && user.enrolledTerm) || SEMESTER;
        const savedIds = (user && Array.isArray(user.enrolledSectionIds)) ? user.enrolledSectionIds : [];
        if (term !== savedTerm) {
            return true;
        }
        if (savedIds.length !== selectedIds.length) {
            return true;
        }
        const savedSet = new Set(savedIds);
        return selectedIds.some(function (id) { return !savedSet.has(id); });
    }, [user, term, selectedIds]);

    function handleToggleSection(sectionId) {
        setSelectedIds(function (prev) {
            return prev.includes(sectionId)
                ? prev.filter(function (id) { return id !== sectionId; })
                : prev.concat([sectionId]);
        });
        setError('');
    }

    async function handleSave(event) {
        event.preventDefault();
        if (saving) {
            return;
        }
        setSaving(true);
        setError('');
        try {
            const res = await saveStudentCourses(term, selectedIds);
            if (!res.ok) {
                setError(res.error || 'Unable to save enrolled courses.');
                return;
            }
            setFeedback(`Saved ${selectedSections.length} enrolled ${selectedSections.length === 1 ? 'course' : 'courses'} for ${term}.`);
        } finally {
            setSaving(false);
        }
    }

    return (
        <>
            <PageHead
                title="My enrolled courses"
                subtitle="Select the courses and sections you are enrolled in this term to map your faculty and check class schedule conflicts."
            />

            <form onSubmit={handleSave}>
                <div className="two-col" style={{ alignItems: 'start' }}>
                    <section className="card">
                        <h2>Course &amp; section catalog</h2>
                        <p className="muted small" style={{ marginBottom: 16 }}>
                            Only faculty members handling your enrolled courses for the selected term will appear in Find faculty and your consultation calendar.
                        </p>
                        <div className="field-row" style={{ marginBottom: 12 }}>
                            <Field
                                name="term"
                                label="Academic term"
                                as="select"
                                value={term}
                                onChange={function (event) {
                                    setTerm(event.target.value);
                                    setError('');
                                }}
                            >
                                {availableTerms.map(function (t) {
                                    return <option key={t} value={t}>{t}</option>;
                                })}
                            </Field>
                            <Field
                                name="courseSearch"
                                label="Filter courses or faculty"
                                value={search}
                                onChange={function (event) { setSearch(event.target.value); }}
                                placeholder="e.g. CCDSALG, S11, Santos"
                            />
                        </div>

                        {error && <div className="form-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

                        {!filteredSections.length ? (
                            <div className="empty">
                                <h3>No matching course sections</h3>
                                <p className="muted">Try another search keyword or academic term.</p>
                            </div>
                        ) : (
                            <div className="course-section-list" role="group" aria-label="Available course sections">
                                {filteredSections.map(function (sec) {
                                    const checked = selectedSet.has(sec.id);
                                    const fac = getFaculty(sec.facultyId);
                                    return (
                                        <label
                                            key={sec.id}
                                            className={`course-section-item ${checked ? 'selected' : ''}`.trim()}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={function () { handleToggleSection(sec.id); }}
                                            />
                                            <div className="course-section-body">
                                                <div className="course-section-head">
                                                    <strong>{sec.courseCode} · {sec.section}</strong>
                                                    <span className="profile-tag">{formatSectionSchedule(sec)}</span>
                                                </div>
                                                <div className="muted small">{sec.courseTitle}</div>
                                                <div className="muted small">
                                                    {fac ? fac.name : 'Faculty'}
                                                    {sec.room || sec.campus ? ` · ${[sec.room, sec.campus].filter(Boolean).join(' · ')}` : ''}
                                                </div>
                                            </div>
                                        </label>
                                    );
                                })}
                            </div>
                        )}

                        <div className="btn-row" style={{ marginTop: 20 }}>
                            <button type="submit" className="btn primary" disabled={saving || !isDirty}>
                                {saving ? 'Saving...' : 'Save enrolled courses'}
                            </button>
                            <Link className="btn" to="/student/faculty">View my term faculty →</Link>
                        </div>
                    </section>

                    <aside className="card">
                        <h2>Mapped term faculty ({mappedFaculty.length})</h2>
                        <p className="muted small" style={{ marginBottom: 16 }}>
                            {term} · {selectedSections.length} {selectedSections.length === 1 ? 'section' : 'sections'} selected
                        </p>

                        {!mappedFaculty.length ? (
                            <div className="empty">
                                <h3>No courses selected</h3>
                                <p className="muted">Select at least one course section to unlock your term faculty and conflict detection.</p>
                            </div>
                        ) : (
                            <div className="mapped-faculty-list">
                                {mappedFaculty.map(function ({ faculty, sections }) {
                                    return (
                                        <div className="mapped-faculty-card" key={faculty.id}>
                                            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                                                <Avatar person={faculty} size="sm" />
                                                <div style={{ minWidth: 0 }}>
                                                    <strong>{faculty.name}</strong>
                                                    <div className="muted small">{faculty.department}</div>
                                                </div>
                                            </div>
                                            <ul className="mapped-section-pills">
                                                {sections.map(function (sec) {
                                                    return (
                                                        <li key={sec.id}>
                                                            <strong>{sec.courseCode} ({sec.section})</strong>
                                                            <span> · {formatSectionSchedule(sec)}</span>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </aside>
                </div>
            </form>
        </>
    );
}
