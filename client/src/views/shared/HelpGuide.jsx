import PageHead from '../../components/PageHead.jsx';

const DEFAULT_NOTICE = 'Need more help? Contact your CCS program coordinator.';

export default function HelpGuide({
    title = 'Help & support',
    subtitle,
    steps = [],
    className = '',
    style,
    notice = DEFAULT_NOTICE,
}) {
    return (
        <>
            <PageHead title={title} subtitle={subtitle} />
            <div className={`stack ${className}`.trim()} style={style}>
                {steps.map(function ([stepTitle, description], index) {
                    return (
                        <section className="card" key={stepTitle}>
                            <span className="badge">Step {index + 1}</span>
                            <h2 className="faculty-spaced">{stepTitle}</h2>
                            <p className="muted">{description}</p>
                        </section>
                    );
                })}
                <div className="notice">{notice}</div>
            </div>
        </>
    );
}
