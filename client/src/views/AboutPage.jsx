import { Link } from 'react-router-dom';
import PageHead from '../components/PageHead.jsx';

const groups = [
    {
        title: 'Client runtime',
        packages: [
            ['react', '^19.3.1'],
            ['react-dom', '^19.3.1'],
            ['react-router-dom', '^7.1.1'],
        ],
    },
    {
        title: 'Client build tools',
        packages: [
            ['vite', '^8.3.5'],
            ['@vitejs/plugin-react', '^6.1.2'],
            ['vite-plugin-singlefile', '^2.3.4'],
        ],
    },
    {
        title: 'Server runtime',
        packages: [
            ['express', '^5.3.0'],
            ['express-session', '^1.18.2'],
            ['connect-mongo', '^5.1.0'],
            ['bcryptjs', '^3.0.2'],
            ['mongoose', '^7.3.4'],
            ['sharp', '^0.35.6'],
            ['dotenv', '^18.0.10'],
        ],
    },
    {
        title: 'Workspace development tool',
        packages: [['concurrently', '^10.0.6']],
    },
    {
        title: 'External stylesheets & fonts',
        packages: [
            ['Google Fonts (Inter)', '400, 500, 600'],
            ['Google Fonts (Lora)', '400, 500'],
        ],
    },
];

export default function AboutPage() {
    return (
        <main className="main">
            <PageHead
                title="About FacultyConnect"
                subtitle="A consultation scheduling portal connecting students with faculty availability."
            />
            <section className="card">
                <h2>Application dependencies</h2>
                <p className="muted">
                    These NPM packages (with workspace manifest version ranges) and external third-party libraries/fonts power FacultyConnect. The lockfile records the installed versions.
                </p>
                <div className="value-grid">
                    {groups.map(function (group) {
                        return (
                            <section className="card" key={group.title}>
                                <h3>{group.title}</h3>
                                <ul>
                                    {group.packages.map(function ([name, version]) {
                                        return <li key={name}><code>{name}</code> <span className="muted">{version}</span></li>;
                                    })}
                                </ul>
                            </section>
                        );
                    })}
                </div>
                <p className="muted small">FacultyConnect · CBAPDEV Group 2</p>
                <Link className="btn" to="/">Back to home</Link>
            </section>
        </main>
    );
}
