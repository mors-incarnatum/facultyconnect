import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UNIVERSITY } from '../utils/presentation.js';
import { useAuthState } from '../hooks/useApp.js';
import { getJson } from '../utils/api.js';
import Avatar from '../components/Avatar.jsx';
import StatusState from '../components/StatusState.jsx';

export default function HomePage() {
    const { user } = useAuthState();
    const [featuredFaculty, setFeaturedFaculty] = useState([]);

    useEffect(function () {
        const controller = new AbortController();
        async function loadFeaturedFaculty() {
            const res = await getJson('/faculty', { signal: controller.signal });
            if (res.aborted) {
                return;
            }
            if (res.ok && Array.isArray(res.data)) {
                setFeaturedFaculty(res.data.slice(0, 3));
            }
        }
        loadFeaturedFaculty();
        return function () {
            controller.abort();
        };
    }, [user]);

    return (
        <div>
            <header className="index-hero">
                <div className="index-nav">
                    <div>
                        <span className="brand">FacultyConnect</span>
                        <div className="muted small">{UNIVERSITY}</div>
                    </div>
                    <div className="btn-row" style={{ margin: 0 }}>
                        {user
                        ? (
                            <Link className="btn primary" to={`/${user.role}`}>Open my workspace</Link>
                        )
                        : (
                            <>
                                <Link className="btn" to="/register">Register</Link>
                                <Link className="btn primary" to="/login">Sign in</Link>
                            </>
                        )}
                    </div>
                </div>
                <h1>A little guidance.<br />A clearer path.</h1>
                <p className="lead">
                    Faculty publish their consultation times. Students find the right person and request a time slot. Everyone can follow the request status in one place.
                </p>
                <div className="btn-row" style={{ marginTop: 0 }}>
                    <Link to={user
                        ? `/${user.role}`
                        : '/login'} className="btn primary">
                        {user
                            ? 'Open my workspace'
                            : 'Sign in to get started'}
                    </Link>
                    {!user && <Link to="/register" className="btn">Create an account</Link>}
                </div>
                <div className="value-grid">
                    <div className="card">
                        <h3>See real availability</h3>
                        <p className="muted">Students check open slots before they ask, so there is no back-and-forth over email.</p>
                    </div>
                    <div className="card">
                        <h3>No double bookings</h3>
                        <p className="muted">A requested slot is held until the faculty member responds, and is re-checked on submit.</p>
                    </div>
                    <div className="card">
                        <h3>Prepared consultations</h3>
                        <p className="muted">Every request carries a topic, so faculty can prepare before the meeting.</p>
                    </div>
                </div>

                <div style={{ marginTop: 48, textAlign: 'left' }}>
                    <h2 style={{ fontSize: 22, marginBottom: 6, textAlign: 'center' }}>Meet your CCS faculty guides</h2>
                    <p className="muted" style={{ textAlign: 'center', marginBottom: 24, fontSize: 14 }}>
                        Connect with professors across Software Technology, Computer Technology, and Information Technology.
                    </p>
                    {featuredFaculty.length === 0
                    ? (
                        <StatusState
                            tone="empty"
                            icon="user"
                            title="Faculty directory preview"
                            description={
                                user
                                    ? 'No faculty profiles are available right now.'
                                    : 'Sign in or create an account to explore faculty profiles and consultation hours.'
                            }
                        />
                    )
                    : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
                            {featuredFaculty.map(function (f) {
                                const subtitle = [f.rank, f.department].filter(Boolean).join(' · ');
                                return (
                                    <div key={f.id} className="card" style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                                        <Avatar person={f} size="lg" />
                                        <div style={{ minWidth: 0, flex: 1 }}>
                                            <strong style={{ display: 'block', fontSize: 15 }}>{f.name}</strong>
                                            {subtitle && (
                                                <div className="muted small" style={{ marginBottom: 6 }}>{subtitle}</div>
                                            )}
                                            {f.motto
                                            ? (
                                                <p className="muted small" style={{ fontStyle: 'italic', margin: 0, lineHeight: 1.4 }}>
                                                    “{f.motto}”
                                                </p>
                                            )
                                            : null}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </header>

            <footer className="footer">
                <span>FacultyConnect · CBAPDEV Group 2</span>
                <Link to="/about">About &amp; dependencies</Link>
            </footer>
        </div>
    );
}
