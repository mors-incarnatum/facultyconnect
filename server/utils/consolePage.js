const { ACTIVITY_PATH, HISTORY_LIMIT } = require('./backendActivity.js');

const DB_STATE_LABELS = {
    0: 'Disconnected',
    1: 'Connected',
    2: 'Connecting',
    3: 'Disconnecting'
};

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
        activityLimit: HISTORY_LIMIT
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
    .probes-card, .activity-card { margin-bottom: 22px; }
    .activity-controls {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: end;
      margin-bottom: 12px;
    }
    .activity-controls[hidden] { display: none; }
    .activity-controls label:not([hidden]) { display: grid; gap: 5px; font-size: 0.82rem; }
    .activity-controls input {
      max-width: 100%;
      font: 0.85rem var(--mono);
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
    }
    .activity-controls input:focus {
      outline: none;
      border-color: var(--accent);
    }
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
        <p>Server diagnostics and live health checks.</p>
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

    <section class="card probes-card">
      <div class="card-head">
        <h2>Live Smoke Checks</h2>
        <span class="latency" id="probes-updated">Checking...</span>
      </div>
      <div class="probe-list" id="probe-list"></div>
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

    <footer>
      <span>Rendered at ${generatedAt}</span>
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

      document.getElementById('run-probes-btn').addEventListener('click', runProbes);

      setupActivity();
      runProbes();
    })();
  </script>
</body>
</html>`;
}

module.exports = {
    getDbStatusLabel,
    renderConsolePage
};
