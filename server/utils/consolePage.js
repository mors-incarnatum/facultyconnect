const { ACTIVITY_PATH, HISTORY_LIMIT } = require('./backendActivity.js');

const DB_STATE_LABELS = {
    0: 'Disconnected',
    1: 'Connected',
    2: 'Connecting',
    3: 'Disconnecting'
};

const API_ROUTE_INVENTORY = [
    { category: 'System & Auth', method: 'GET', path: '/api/session', auth: 'Public', description: 'Restore current authenticated session state (also Render healthCheckPath).' },
    { category: 'System & Auth', method: 'POST', path: '/api/login', auth: 'Public', description: 'Authenticate a student or faculty account and start a session.' },
    { category: 'System & Auth', method: 'POST', path: '/api/register', auth: 'Public', description: 'Register a new student or faculty account.' },
    { category: 'System & Auth', method: 'GET', path: '/api/getCheckEmail', auth: 'Public', description: 'Check email availability during registration (?email=...).' },
    { category: 'System & Auth', method: 'POST', path: '/api/logout', auth: 'Public', description: 'Destroy the current session and clear the session cookie.' },
    { category: 'System & Auth', method: 'GET', path: '/api/favicon.ico', auth: 'Public', description: 'Return 204 for browser favicon requests.' },

    { category: 'Account & Profile', method: 'GET', path: '/api/users/:id', auth: 'Auth', description: 'Return the signed-in user summary for the matching account ID.' },
    { category: 'Account & Profile', method: 'GET', path: '/api/account/profile', auth: 'Auth', description: 'Load the signed-in user full profile and linked class sections.' },
    { category: 'Account & Profile', method: 'POST', path: '/api/account/profile', auth: 'Auth', description: 'Update personal or directory profile details.' },
    { category: 'Account & Profile', method: 'POST', path: '/api/account/academic', auth: 'Auth', description: 'Update academic details and class schedule.' },
    { category: 'Account & Profile', method: 'POST', path: '/api/account/password', auth: 'Auth', description: 'Change password after verifying the current password.' },
    { category: 'Account & Profile', method: 'GET', path: '/api/profile-photos/:id', auth: 'Public / Auth', description: 'Load managed JPEG profile photo (faculty public; student restricted).' },

    { category: 'Public Directory', method: 'GET', path: '/api/faculty', auth: 'Public', description: 'Search the public faculty directory.' },
    { category: 'Public Directory', method: 'GET', path: '/api/faculty/:id', auth: 'Public', description: 'Load a faculty member public profile and availability.' },
    { category: 'Public Directory', method: 'GET', path: '/api/course-sections', auth: 'Public', description: 'List published course sections for the current term.' },

    { category: 'Faculty Workspace', method: 'GET', path: '/api/faculty/workspace', auth: 'Faculty', description: 'Load the authenticated faculty workspace data.' },
    { category: 'Faculty Workspace', method: 'GET', path: '/api/faculty/consultations', auth: 'Faculty', description: 'List consultations assigned to the authenticated faculty member.' },
    { category: 'Faculty Workspace', method: 'GET', path: '/api/faculty/consultations/:id', auth: 'Faculty', description: 'Load details for one faculty consultation.' },
    { category: 'Faculty Workspace', method: 'POST', path: '/api/faculty/consultations/:id/status', auth: 'Faculty', description: 'Update a consultation status.' },
    { category: 'Faculty Workspace', method: 'GET', path: '/api/faculty/availability', auth: 'Faculty', description: 'Load the faculty member weekly schedule and slots.' },
    { category: 'Faculty Workspace', method: 'POST', path: '/api/faculty/slots', auth: 'Faculty', description: 'Create a one-off faculty consultation slot.' },
    { category: 'Faculty Workspace', method: 'POST', path: '/api/faculty/slots/:id', auth: 'Faculty', description: 'Update an existing faculty consultation slot.' },
    { category: 'Faculty Workspace', method: 'POST', path: '/api/faculty/slots/:id/remove', auth: 'Faculty', description: 'Remove a faculty consultation slot.' },
    { category: 'Faculty Workspace', method: 'POST', path: '/api/faculty/schedule', auth: 'Faculty', description: 'Publish the authenticated faculty weekly schedule.' },

    { category: 'Student Workspace', method: 'GET', path: '/api/student/workspace', auth: 'Student', description: 'Load the authenticated student workspace data.' },
    { category: 'Student Workspace', method: 'GET', path: '/api/student/appointments', auth: 'Student', description: 'List the authenticated student appointments.' },
    { category: 'Student Workspace', method: 'GET', path: '/api/student/courses', auth: 'Student', description: 'List the authenticated student enrolled courses.' },
    { category: 'Student Workspace', method: 'GET', path: '/api/getCheckSlot', auth: 'Student', description: 'Check whether a consultation slot is still available to book.' },
    { category: 'Student Workspace', method: 'POST', path: '/api/appointments', auth: 'Student', description: 'Request a consultation appointment.' },
    { category: 'Student Workspace', method: 'POST', path: '/api/appointments/:id/topic', auth: 'Student', description: 'Edit the topic on a consultation request.' },
    { category: 'Student Workspace', method: 'POST', path: '/api/appointments/:id/delete-topic', auth: 'Student', description: 'Remove the topic from a consultation request.' },
    { category: 'Student Workspace', method: 'POST', path: '/api/appointments/:id/cancel', auth: 'Student', description: 'Cancel a consultation appointment.' }
];

function getDbStatusLabel(readyState) {
    return DB_STATE_LABELS[readyState] || 'Unknown';
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeJsonForScript(value) {
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

function formatUptime(totalSeconds) {
function hasMinuteOrGreater(days, hours, minutes) {
    if (minutes > 0) {
        return true;
    }
    if (hours > 0) {
        return true;
    }
    return days > 0;
}

    const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0 || days > 0) parts.push(`${hours}h`);
    if (hasMinuteOrGreater(days, hours, minutes)) parts.push(`${minutes}m`);
    parts.push(`${secs}s`);
    return parts.join(' ');
}

function dbStatusClass(dbOk) {
    if (dbOk) {
        return 'ok';
    }
    return 'warn';
}

function renderConsolePage(meta) {
    const info = meta || {};
    const dbStatus = getDbStatusLabel(info.dbReadyState);
    const dbOk = info.dbReadyState === 1;
    const uptimeSeconds = Math.max(0, Math.floor(Number(info.uptimeSeconds) || 0));
    let modeLabel = 'Backend-only mode';
    if (info.clientDistExists) {
        modeLabel = 'SPA build detected';
    }
    const nodeEnv = escapeHtml(info.nodeEnv || 'development');
    const nodeVersion = escapeHtml(info.nodeVersion || process.version);
    const timezone = escapeHtml(info.timezone || 'System default');
    const generatedAt = escapeHtml(info.generatedAt || new Date().toISOString());

    const clientBootstrap = safeJsonForScript({
        initialUptimeSeconds: uptimeSeconds,
        activityAccess: info.activityAccess || 'disabled',
        activityPath: ACTIVITY_PATH,
        activityLimit: HISTORY_LIMIT,
        routes: API_ROUTE_INVENTORY
    });

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FacultyConnect Backend Console</title>
  <style>
    :root {
      --bg: #0b0f14;
      --surface: #121821;
      --surface-2: #18202c;
      --border: #253041;
      --text: #e6edf3;
      --muted: #8b9bb0;
      --accent: #3b82f6;
      --accent-soft: rgba(59, 130, 246, 0.14);
      --ok: #22c55e;
      --ok-soft: rgba(34, 197, 94, 0.14);
      --warn: #f59e0b;
      --warn-soft: rgba(245, 158, 11, 0.14);
      --err: #ef4444;
      --err-soft: rgba(239, 68, 68, 0.14);
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
      --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      max-width: 1180px;
      margin: 0 auto;
      padding: 28px 20px 48px;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 22px;
    }
    .title-group h1 {
      margin: 0;
      font-size: 1.35rem;
      font-weight: 650;
      letter-spacing: -0.01em;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .title-group p {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 0.9rem;
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
    }
    .badge.ok {
      border-color: rgba(34, 197, 94, 0.35);
      background: var(--ok-soft);
      color: #86efac;
    }
    .badge.warn {
      border-color: rgba(245, 158, 11, 0.35);
      background: var(--warn-soft);
      color: #fcd34d;
    }
    .badge.err {
      border-color: rgba(239, 68, 68, 0.35);
      background: var(--err-soft);
      color: #fca5a5;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
    }
    button {
      font-family: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      padding: 7px 13px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      cursor: pointer;
      transition: border-color 0.15s, background 0.15s;
    }
    button:hover { border-color: #3d4f69; background: #1f2937; }
    button.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    button.primary:hover { background: #2563eb; border-color: #2563eb; }
    .telemetry {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 12px;
      margin-bottom: 22px;
    }
    .stat {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
    }
    .stat-label {
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      margin-bottom: 4px;
    }
    .stat-value {
      font-family: var(--mono);
      font-size: 0.96rem;
      font-weight: 600;
      color: var(--text);
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1.15fr;
      gap: 18px;
      margin-bottom: 22px;
    }
    @media (max-width: 900px) {
      .grid { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
    }
    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 12px;
    }
    .card-head h2 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
    }
    .probe-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .probe-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .probe-meta {
      min-width: 0;
    }
    .probe-path {
      font-family: var(--mono);
      font-size: 0.85rem;
      font-weight: 600;
    }
    .probe-detail {
      font-size: 0.8rem;
      color: var(--muted);
      margin-top: 2px;
    }
    .probe-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .latency {
      font-family: var(--mono);
      font-size: 0.78rem;
      color: var(--muted);
    }
    .tester-row {
      display: flex;
      gap: 8px;
      margin-bottom: 10px;
    }
    select, input, textarea {
      font-family: var(--mono);
      font-size: 0.85rem;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
    }
    select:focus, input:focus, textarea:focus {
      outline: none;
      border-color: var(--accent);
    }
    .tester-row input { flex: 1; min-width: 0; }
    textarea {
      width: 100%;
      min-height: 76px;
      resize: vertical;
      margin-bottom: 10px;
      display: none;
    }
    textarea.visible { display: block; }
    pre {
      margin: 0;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      font-family: var(--mono);
      font-size: 0.8rem;
      line-height: 1.45;
      overflow: auto;
      max-height: 290px;
      color: #cbd5e1;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 12px;
    }
    .filter-bar input {
      flex: 1;
      min-width: 200px;
      font-family: var(--sans);
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .tab {
      font-size: 0.78rem;
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .tab.active {
      background: var(--accent-soft);
      border-color: rgba(59, 130, 246, 0.45);
      color: #93c5fd;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.86rem;
    }
    th, td {
      text-align: left;
      padding: 9px 10px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th {
      font-size: 0.74rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      font-weight: 600;
    }
    tr.route-row { cursor: pointer; }
    tr.route-row:hover td { background: rgba(255, 255, 255, 0.025); }
    .method {
      display: inline-block;
      font-family: var(--mono);
      font-size: 0.74rem;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 5px;
    }
    .method.GET { background: var(--ok-soft); color: #86efac; }
    .method.POST { background: var(--accent-soft); color: #93c5fd; }
    .path-cell {
      font-family: var(--mono);
      font-size: 0.83rem;
      color: var(--text);
      white-space: nowrap;
    }
    .activity-card { margin-bottom: 22px; }
    .activity-controls {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: end;
      margin-bottom: 12px;
    }
    .activity-controls[hidden] { display: none; }
    .activity-controls label:not([hidden]) { display: grid; gap: 5px; font-size: 0.82rem; }
    .activity-controls input { max-width: 100%; }
    .activity-window {
      max-height: 320px;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg);
    }
    .activity-window th { position: sticky; top: 0; background: var(--surface-2); }
    .activity-window tbody td { font: 0.8rem/1.45 var(--mono); }
    .activity-window .activity-time, .activity-window .activity-duration { color: var(--muted); white-space: nowrap; }
    .activity-window .activity-error { color: #fca5a5; }
    .activity-empty { margin: 0; padding: 12px; color: var(--muted); font-size: 0.85rem; }
    .auth-pill {
      font-size: 0.75rem;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--muted);
      white-space: nowrap;
    }
    footer {
      margin-top: 18px;
      color: var(--muted);
      font-size: 0.78rem;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="title-group">
        <h1>
          <span>FacultyConnect Backend Console</span>
          <span class="badge ok"><span class="dot"></span>Online</span>
        </h1>
        <p>Express 5 + Mongoose API server diagnostics, live health checks, and endpoint explorer.</p>
      </div>
      <div class="header-actions">
        <span class="badge">${escapeHtml(modeLabel)}</span>
        <button id="run-probes-btn" type="button" class="primary">Run Health Checks</button>
      </div>
    </header>

    <section class="telemetry" aria-label="Server telemetry">
      <div class="stat">
        <div class="stat-label">Database</div>
        <div class="stat-value"><span class="badge ${dbStatusClass(dbOk)}"><span class="dot"></span>${escapeHtml(dbStatus)}</span></div>
      </div>
      <div class="stat">
        <div class="stat-label">Environment</div>
        <div class="stat-value">${nodeEnv}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Node.js</div>
        <div class="stat-value">${nodeVersion}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Timezone</div>
        <div class="stat-value">${timezone}</div>
      </div>
      <div class="stat">
        <div class="stat-label">Process Uptime</div>
        <div class="stat-value" id="uptime-value">${escapeHtml(formatUptime(uptimeSeconds))}</div>
      </div>
    </section>

    <section class="grid">
      <div class="card">
        <div class="card-head">
          <h2>Live Smoke Checks</h2>
          <span class="latency" id="probes-updated">Checking...</span>
        </div>
        <div class="probe-list" id="probe-list"></div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>API Endpoint Tester</h2>
          <span class="badge" id="tester-status">Ready</span>
        </div>
        <form id="tester-form">
          <div class="tester-row">
            <select id="tester-method" aria-label="HTTP method">
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
            <input id="tester-path" type="text" value="/api/session" placeholder="/api/..." aria-label="API path" />
            <button type="submit" class="primary">Send</button>
          </div>
          <textarea id="tester-body" placeholder='{"email": "...", "password": "..."}' aria-label="JSON request body"></textarea>
        </form>
        <pre id="tester-output">Select a route below or click Send to inspect a live /api response.</pre>
      </div>
    </section>

    <section class="card activity-card" aria-labelledby="activity-title">
      <div class="card-head">
        <h2 id="activity-title">Live Server Activity</h2>
        <span class="badge" id="activity-status" role="status">Disconnected</span>
      </div>
      <form class="activity-controls" id="activity-form" hidden>
        <label id="activity-token-label" hidden>
          Operator token
          <input id="activity-token" type="password" autocomplete="off" spellcheck="false" />
        </label>
        <button id="activity-connect" type="submit">Connect</button>
      </form>
      <div class="activity-window" role="region" aria-label="Recent server activity" tabindex="0">
        <p class="activity-empty" id="activity-empty">Waiting for server activity.</p>
        <table id="activity-table" hidden>
          <thead>
            <tr>
              <th scope="col">Time</th>
              <th scope="col">Request or event</th>
              <th scope="col">Result</th>
              <th scope="col">Duration</th>
            </tr>
          </thead>
          <tbody id="activity-rows"></tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>API Route Inventory</h2>
        <span class="latency" id="route-count"></span>
      </div>
      <div class="filter-bar">
        <input id="route-search" type="search" placeholder="Filter by path, method, auth, or description..." aria-label="Filter API routes" />
        <div class="tabs" id="category-tabs"></div>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Method</th>
              <th>Endpoint</th>
              <th>Auth</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody id="route-tbody"></tbody>
        </table>
      </div>
    </section>

    <footer>
      <span>Rendered at ${generatedAt}</span>
      <span>Tip: Click any GET row to run it in the tester, or any POST row to load its path.</span>
    </footer>
  </div>

  <script>
    (function () {
      const BOOT = ${clientBootstrap};
      const probes = [
        { id: 'session', path: '/api/session', label: 'Session & Health Probe' },
        { id: 'faculty', path: '/api/faculty', label: 'Public Faculty Directory' },
        { id: 'courses', path: '/api/course-sections', label: 'Published Course Sections' }
      ];

      let uptime = BOOT.initialUptimeSeconds;
      let activeCategory = 'All';

      function setupActivity() {
        const form = document.getElementById('activity-form');
        const button = document.getElementById('activity-connect');
        const tokenInput = document.getElementById('activity-token');
        const status = document.getElementById('activity-status');
        const empty = document.getElementById('activity-empty');
        const table = document.getElementById('activity-table');
        const rows = document.getElementById('activity-rows');
        const tokenRequired = BOOT.activityAccess === 'token';
        let connection;

        function setStatus(label, tone) {
          status.textContent = label;
          status.className = 'badge ' + tone;
        }

        function showActivity(entry) {
          const row = rows.insertRow(0);
          const time = row.insertCell();
          time.className = 'activity-time';
          time.textContent = new Date(entry.time).toLocaleTimeString();
          time.title = entry.time;
          const event = row.insertCell();
          const result = row.insertCell();
          const duration = row.insertCell();
          duration.className = 'activity-duration';
          if (entry.type === 'http') {
            event.textContent = entry.method + ' ' + entry.route;
            if (entry.action) {
              event.textContent = entry.action + ' · ' + event.textContent;
            }
            result.textContent = entry.outcome;
            if (entry.status !== null) {
              result.textContent = String(entry.status);
              if (entry.outcome !== 'completed') {
                result.textContent += ' ' + entry.outcome;
              }
            }
            if (entry.status >= 400 || entry.outcome === 'aborted') {
              result.className = 'activity-error';
            }
            duration.textContent = entry.durationMs + ' ms';
          } else {
            event.textContent = entry.event;
            if (entry.detail) {
              event.textContent += ' (' + entry.detail + ')';
            }
            result.textContent = entry.outcome;
            if (entry.outcome === 'failed') {
              result.className = 'activity-error';
            }
          }
          if (rows.rows.length > BOOT.activityLimit) {
            rows.deleteRow(-1);
          }
          empty.hidden = true;
          table.hidden = false;
        }

        async function readActivity(body) {
          const reader = body.pipeThrough(new TextDecoderStream()).getReader();
          let pending = '';
          try {
            let chunk = await reader.read();
            while (!chunk.done) {
              const lines = (pending + chunk.value).split('\\n');
              pending = lines.pop();
              for (const line of lines) {
                if (line) {
                  showActivity(JSON.parse(line));
                }
              }
              chunk = await reader.read();
            }
          } finally {
            reader.releaseLock();
          }
        }

        async function connect() {
          const request = new AbortController();
          connection = request;
          const headers = {};
          if (tokenRequired) {
            headers.Authorization = 'Bearer ' + tokenInput.value.trim();
            tokenInput.value = '';
          }
          tokenInput.disabled = true;
          button.textContent = 'Disconnect';
          setStatus('Connecting', 'warn');
          try {
            const response = await fetch(BOOT.activityPath, {
              cache: 'no-store', credentials: 'omit', redirect: 'error', headers, signal: request.signal
            });
            if (response.status === 401) {
              setStatus('Invalid operator token', 'err');
              return;
            }
            const contentType = response.headers.get('Content-Type') || '';
            if (!response.ok || !contentType.startsWith('application/x-ndjson')) {
              setStatus('Feed unavailable (' + response.status + ')', 'err');
              return;
            }
            rows.replaceChildren();
            empty.hidden = false;
            empty.textContent = 'Waiting for server activity.';
            table.hidden = true;
            setStatus('Live', 'ok');
            await readActivity(response.body);
            setStatus('Disconnected', 'warn');
          } catch (_) {
            if (request.signal.aborted) {
              setStatus('Disconnected', 'warn');
            } else {
              setStatus('Connection lost', 'err');
            }
          } finally {
            request.abort();
            connection = null;
            tokenInput.disabled = false;
            button.textContent = 'Connect';
          }
        }

        if (BOOT.activityAccess === 'disabled') {
          setStatus('Unavailable', 'warn');
          empty.textContent = 'Server activity is available in the backend process logs. The browser feed requires HTTPS and an operator token.';
          if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
            empty.textContent = 'Start the backend locally with npm run dev, then reopen this console to view activity.';
          }
          return;
        }
        form.hidden = false;
        document.getElementById('activity-token-label').hidden = !tokenRequired;
        if (tokenRequired) {
          tokenInput.required = true;
          empty.textContent = 'Enter the operator token to watch server activity.';
        } else {
          connect();
        }
        form.addEventListener('submit', function (event) {
          event.preventDefault();
          if (connection) {
            connection.abort();
            return;
          }
          connect();
        });
      }

      function formatUptimeClient(totalSeconds) {
        const s = Math.max(0, Math.floor(totalSeconds));
        const d = Math.floor(s / 86400);
        const h = Math.floor((s % 86400) / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = s % 60;
        const parts = [];
        if (d > 0) parts.push(d + 'd');
        if (h > 0 || d > 0) parts.push(h + 'h');
        if (m > 0 || h > 0 || d > 0) parts.push(m + 'm');
        parts.push(sec + 's');
        return parts.join(' ');
      }

      const uptimeEl = document.getElementById('uptime-value');
      setInterval(function () {
        uptime += 1;
        uptimeEl.textContent = formatUptimeClient(uptime);
      }, 1000);

      function summarizeProbe(path, payload) {
        if (!payload || typeof payload !== 'object') return 'Non-JSON response';
        if (path === '/api/session') {
          return payload.authenticated
            ? 'Authenticated as ' + (payload.user && payload.user.role ? payload.user.role : 'user')
            : 'Unauthenticated (healthy)';
        }
        if (path === '/api/faculty') {
          const list = Array.isArray(payload.faculty) ? payload.faculty : (Array.isArray(payload.results) ? payload.results : []);
          return list.length + ' faculty record(s) returned';
        }
        if (path === '/api/course-sections') {
          const list = Array.isArray(payload.courseSections) ? payload.courseSections : (Array.isArray(payload.sections) ? payload.sections : []);
          return list.length + ' course section(s) returned';
        }
        return payload.ok ? 'OK' : (payload.error || 'Error');
      }

      async function runProbes() {
        const listEl = document.getElementById('probe-list');
        const updatedEl = document.getElementById('probes-updated');
        updatedEl.textContent = 'Running...';
        listEl.innerHTML = '';

        const rows = await Promise.all(probes.map(async function (probe) {
          const started = performance.now();
          try {
            const res = await fetch(probe.path, { credentials: 'include', cache: 'no-store' });
            const ms = Math.round(performance.now() - started);
            let data = null;
            try { data = await res.json(); } catch (_) {}
            return {
              probe: probe,
              ok: res.ok,
              status: res.status,
              ms: ms,
              detail: summarizeProbe(probe.path, data)
            };
          } catch (err) {
            return {
              probe: probe,
              ok: false,
              status: 'ERR',
              ms: Math.round(performance.now() - started),
              detail: 'Network error'
            };
          }
        }));

        rows.forEach(function (row) {
          const item = document.createElement('div');
          item.className = 'probe-item';
          const meta = document.createElement('div');
          meta.className = 'probe-meta';
          const pathEl = document.createElement('div');
          pathEl.className = 'probe-path';
          pathEl.textContent = row.probe.path;
          const detailEl = document.createElement('div');
          detailEl.className = 'probe-detail';
          detailEl.textContent = row.probe.label + ' — ' + row.detail;
          meta.appendChild(pathEl);
          meta.appendChild(detailEl);

          const right = document.createElement('div');
          right.className = 'probe-right';
          const lat = document.createElement('span');
          lat.className = 'latency';
          lat.textContent = row.ms + ' ms';
          const badge = document.createElement('span');
          badge.className = 'badge ' + (row.ok ? 'ok' : 'err');
          badge.textContent = String(row.status);
          right.appendChild(lat);
          right.appendChild(badge);

          item.appendChild(meta);
          item.appendChild(right);
          listEl.appendChild(item);
        });

        updatedEl.textContent = 'Last checked ' + new Date().toLocaleTimeString();
      }

      const methodEl = document.getElementById('tester-method');
      const pathEl = document.getElementById('tester-path');
      const bodyEl = document.getElementById('tester-body');
      const outputEl = document.getElementById('tester-output');
      const statusEl = document.getElementById('tester-status');

      function syncBodyVisibility() {
        if (methodEl.value === 'POST') {
          bodyEl.classList.add('visible');
        } else {
          bodyEl.classList.remove('visible');
        }
      }
      methodEl.addEventListener('change', syncBodyVisibility);

      async function sendTestRequest() {
        const method = methodEl.value;
        let target = pathEl.value.trim() || '/api/session';
        if (!target.startsWith('/api')) {
          target = '/api' + (target.startsWith('/') ? target : '/' + target);
          pathEl.value = target;
        }

        const options = {
          method: method,
          credentials: 'include',
          cache: 'no-store',
          headers: {}
        };

        if (method === 'POST') {
          const raw = bodyEl.value.trim();
          if (raw) {
            try {
              JSON.parse(raw);
            } catch (e) {
              statusEl.className = 'badge err';
              statusEl.textContent = 'Invalid JSON';
              outputEl.textContent = 'Request body must be valid JSON: ' + e.message;
              return;
            }
            options.headers['Content-Type'] = 'application/json';
            options.body = raw;
          } else {
            options.headers['Content-Type'] = 'application/json';
            options.body = '{}';
          }
        }

        statusEl.className = 'badge warn';
        statusEl.textContent = 'Sending...';
        const started = performance.now();
        try {
          const res = await fetch(target, options);
          const ms = Math.round(performance.now() - started);
          const text = await res.text();
          let formatted = text;
          try {
            formatted = JSON.stringify(JSON.parse(text), null, 2);
          } catch (_) {}
          statusEl.className = 'badge ' + (res.ok ? 'ok' : 'err');
          statusEl.textContent = res.status + ' (' + ms + ' ms)';
          outputEl.textContent = formatted || '(empty response body)';
        } catch (err) {
          statusEl.className = 'badge err';
          statusEl.textContent = 'Network Error';
          outputEl.textContent = String(err && err.message ? err.message : err);
        }
      }

      document.getElementById('tester-form').addEventListener('submit', function (e) {
        e.preventDefault();
        sendTestRequest();
      });

      const categories = ['All'].concat(Array.from(new Set(BOOT.routes.map(function (r) { return r.category; }))));
      const tabsEl = document.getElementById('category-tabs');
      const searchEl = document.getElementById('route-search');
      const tbodyEl = document.getElementById('route-tbody');
      const routeCountEl = document.getElementById('route-count');

      function renderTabs() {
        tabsEl.innerHTML = '';
        categories.forEach(function (cat) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tab' + (cat === activeCategory ? ' active' : '');
          btn.textContent = cat;
          btn.addEventListener('click', function () {
            activeCategory = cat;
            renderTabs();
            renderRoutes();
          });
          tabsEl.appendChild(btn);
        });
      }

      function renderRoutes() {
        const q = searchEl.value.trim().toLowerCase();
        const filtered = BOOT.routes.filter(function (r) {
          if (activeCategory !== 'All' && r.category !== activeCategory) return false;
          if (!q) return true;
          return (
            r.path.toLowerCase().includes(q) ||
            r.method.toLowerCase().includes(q) ||
            r.auth.toLowerCase().includes(q) ||
            r.description.toLowerCase().includes(q)
          );
        });

        routeCountEl.textContent = filtered.length + ' of ' + BOOT.routes.length + ' endpoints';
        tbodyEl.innerHTML = '';

        filtered.forEach(function (route) {
          const tr = document.createElement('tr');
          tr.className = 'route-row';
          tr.addEventListener('click', function () {
            methodEl.value = route.method;
            pathEl.value = route.path;
            syncBodyVisibility();
            if (route.method === 'GET' && route.path.indexOf(':') === -1) {
              sendTestRequest();
            } else {
              pathEl.focus();
            }
          });

          const tdMethod = document.createElement('td');
          const mSpan = document.createElement('span');
          mSpan.className = 'method ' + route.method;
          mSpan.textContent = route.method;
          tdMethod.appendChild(mSpan);

          const tdPath = document.createElement('td');
          tdPath.className = 'path-cell';
          tdPath.textContent = route.path;

          const tdAuth = document.createElement('td');
          const aSpan = document.createElement('span');
          aSpan.className = 'auth-pill';
          aSpan.textContent = route.auth;
          tdAuth.appendChild(aSpan);

          const tdDesc = document.createElement('td');
          tdDesc.textContent = route.description;

          tr.appendChild(tdMethod);
          tr.appendChild(tdPath);
          tr.appendChild(tdAuth);
          tr.appendChild(tdDesc);
          tbodyEl.appendChild(tr);
        });
      }

      searchEl.addEventListener('input', renderRoutes);
      document.getElementById('run-probes-btn').addEventListener('click', runProbes);

      renderTabs();
      renderRoutes();
      setupActivity();
      runProbes();
    })();
  </script>
</body>
</html>`;
}

module.exports = {
    API_ROUTE_INVENTORY,
    getDbStatusLabel,
    renderConsolePage
};
