import { Link } from 'react-router-dom';
import { UNIVERSITY } from '../../utils/presentation.js';

export default function AuthLayout({ children }) {
    return (
        <div className="auth">
            <aside className="auth-side">
                <Link to="/" className="brand">FacultyConnect</Link>
                <div className="brand-sub muted small">{UNIVERSITY}</div>
                <div className="tag">
                    <h2>A little guidance.<br />A clearer path.</h2>
                    <p>Find faculty availability, request a consultation, and keep every appointment in one place.</p>
                    <div className="line" />
                    <strong>For students and faculty members</strong>
                </div>
            </aside>
            <main className="auth-main">{children}</main>
        </div>
    );
}
