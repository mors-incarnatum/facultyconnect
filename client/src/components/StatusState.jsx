import { useId } from 'react';

export default function StatusState({
  layout = 'card',
  tone = 'empty',
  icon,
  eyebrow,
  title,
  as: HeadingTag,
  description,
  actions,
  hint,
  role,
  className = ''
}) {
  const defaultIcons = {
    error: 'alert',
    warning: 'warning',
    loading: 'spinner',
    empty: 'inbox'
  };

  const resolvedIcon = icon || defaultIcons[tone] || 'inbox';

  let resolvedRole = role;
  if (resolvedRole === undefined) {
    if (tone === 'error') {
      resolvedRole = 'alert';
    } else if (tone === 'loading' || tone === 'warning') {
      resolvedRole = 'status';
    }
  }

  const generatedId = useId();
  const defaultHeadingTag = layout === 'page'
      ? 'h1'
      : 'h3';
  const Tag = HeadingTag || defaultHeadingTag;
  const headingId = title
      ? generatedId
      : undefined;

  const renderIconContent = () => {
    if (resolvedIcon === 'spinner') {
      return <span className="status-spinner" aria-hidden="true" />;
    }

    const iconSvgs = {
      alert: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
      ),
      'wifi-off': (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <line x1="1" y1="1" x2="23" y2="23"></line>
          <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"></path>
          <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"></path>
          <path d="M10.71 5.05A16 16 0 0 1 22.58 9"></path>
          <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"></path>
          <path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path>
          <line x1="12" y1="20" x2="12.01" y2="20"></line>
        </svg>
      ),
      warning: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
          <line x1="12" y1="9" x2="12" y2="13"></line>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
      ),
      search: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
      ),
      calendar: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="16" y1="2" x2="16" y2="6"></line>
          <line x1="8" y1="2" x2="8" y2="6"></line>
          <line x1="3" y1="10" x2="21" y2="10"></line>
        </svg>
      ),
      inbox: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline>
          <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path>
        </svg>
      ),
      user: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
          <circle cx="12" cy="7" r="4"></circle>
        </svg>
      ),
      clock: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
      ),
      book: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
        </svg>
      )
    };

    return iconSvgs[resolvedIcon] || iconSvgs.inbox;
  };

  const content = (
    <>
      <div className="status-state-icon" aria-hidden="true">
        {renderIconContent()}
      </div>
      {eyebrow && <div className="status-state-eyebrow">{eyebrow}</div>}
      {title && (
        <Tag id={headingId} className="status-state-title">
          {title}
        </Tag>
      )}
      {description && <div className="status-state-desc">{description}</div>}
      {actions && <div className="status-state-actions">{actions}</div>}
      {hint && <p className="status-state-hint">{hint}</p>}
    </>
  );

  if (layout === 'page') {
    return (
      <main
        className={`state-screen ${className}`.trim()}
        role={resolvedRole}
        aria-busy={tone === 'loading'
            ? 'true'
            : undefined}
      >
        <div className="state-brand" aria-hidden="true">
          <span className="state-brand-mark">FC</span>
          <span className="state-brand-name">FacultyConnect</span>
        </div>
        <section
          className={`card status-state status-state--${tone}`}
          aria-labelledby={title
              ? headingId
              : undefined}
        >
          {content}
        </section>
      </main>
    );
  }

  if (layout === 'inline') {
    return (
      <div
        className={`status-state status-state--inline status-state--${tone} ${className}`.trim()}
        role={resolvedRole}
        aria-busy={tone === 'loading'
            ? 'true'
            : undefined}
      >
        {content}
      </div>
    );
  }

  return (
    <div
      className={`card status-state status-state--${tone} ${className}`.trim()}
      role={resolvedRole}
      aria-busy={tone === 'loading'
          ? 'true'
          : undefined}
    >
      {content}
    </div>
  );
}
