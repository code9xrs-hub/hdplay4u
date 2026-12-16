const FALLBACK_SPEC = {
  api_name: "HDPlay4u Scraper API",
  version: "2.0.0",
  status: "Active"
};

function toggleMobileSidebar() {
  const sidebar = document.getElementById('docsSidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (!sidebar || !overlay) return;
  sidebar.classList.toggle('open');
  overlay.classList.toggle('active');
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('docsSidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (!sidebar || !overlay) return;
  sidebar.classList.remove('open');
  overlay.classList.remove('active');
}

async function loadDocs() {
  const host = window.location.hostname;
  let origin = window.location.origin.startsWith('http')
    ? window.location.origin
    : 'http://localhost:3000';
  if (window.HDPLAY4U_API_ORIGIN) {
    origin = String(window.HDPLAY4U_API_ORIGIN).replace(/\/+$/, '');
  } else if ((host === 'localhost' || host === '127.0.0.1') && window.location.port !== '3000') {
    origin = 'http://localhost:3000';
  }
  document.getElementById('baseUrlText').textContent = `${origin}/api`;

  try {
    const res = await fetch(`${origin}/api/docs?format=json`);
    const text = await res.text();
    const spec = JSON.parse(text);
    renderSpec(spec, origin);
  } catch (err) {
    document.getElementById('endpointsContainer').innerHTML = `
      <div class="endpoint-card" style="padding:1.5rem;color:#dc2626;">
        Could not fetch live spec from ${origin}/api/docs. Make sure the server is running on port 3000.
      </div>
    `;
  }
}

function renderSpec(spec, origin) {
  document.getElementById('docTitle').textContent = spec.api_name || FALLBACK_SPEC.api_name;
  document.getElementById('docVersion').textContent = `v${spec.version || '2.0.0'}`;
  document.getElementById('docStatus').textContent = `● ${spec.status || 'Active'}`;
  document.getElementById('docDesc').textContent = spec.description || '';

  // Render Sources
  const sourcesContainer = document.getElementById('sourcesContainer');
  sourcesContainer.innerHTML = (spec.sources || []).map(src => `
    <div class="source-card">
      <h3>${escapeHtml(src.name)}</h3>
      <span class="source-domain">${escapeHtml(src.domain)}</span>
      <ul>
        ${(src.features || []).map(f => `<li>${escapeHtml(f)}</li>`).join('')}
      </ul>
    </div>
  `).join('');

  // Group Endpoints for Sidebar
  const groups = {};
  (spec.endpoints || []).forEach(ep => {
    const g = ep.group || 'General';
    if (!groups[g]) groups[g] = [];
    groups[g].push(ep);
  });

  const sidebar = document.getElementById('sidebarEndpoints');
  sidebar.innerHTML = Object.keys(groups).map(groupName => `
    <div class="nav-group">
      <div class="nav-group-title">${escapeHtml(groupName)}</div>
      ${groups[groupName].map(ep => `
        <a href="#ep-${escapeHtml(ep.id)}" class="nav-link" onclick="closeMobileSidebar()">
          <span class="method-pill">${escapeHtml(ep.method)}</span>
          <span>${escapeHtml(ep.path)}</span>
        </a>
      `).join('')}
    </div>
  `).join('');

  // Render Endpoint Cards
  const endpointsContainer = document.getElementById('endpointsContainer');
  endpointsContainer.innerHTML = (spec.endpoints || []).map((ep, idx) => {
    const params = ep.query_parameters || [];
    const paramsHtml = params.length > 0 ? `
      <div class="sub-label">Query Parameters</div>
      <div class="table-scroll-wrap">
        <table class="params-table">
          <thead>
            <tr>
              <th>Parameter</th>
              <th>Type</th>
              <th>Required</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${params.map(p => `
              <tr>
                <td><span class="param-name">${escapeHtml(p.name)}</span></td>
                <td><code>${escapeHtml(p.type)}</code></td>
                <td>
                  <span class="param-req ${p.required ? 'yes' : 'no'}">
                    ${p.required ? 'Required' : 'Optional'}
                  </span>
                </td>
                <td>${escapeHtml(p.description)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    ` : `<p style="font-size:0.83rem;color:var(--text-secondary);margin-bottom:1rem;">No query parameters required.</p>`;

    const sampleUrl = (ep.sample_request || `${origin}${ep.path}`).replace('http://localhost:3000', origin);

    return `
      <article id="ep-${escapeHtml(ep.id)}" class="endpoint-card">
        <div class="endpoint-header">
          <div class="endpoint-route">
            <span class="method-badge">${escapeHtml(ep.method)}</span>
            <span class="path-text">${escapeHtml(ep.path)}</span>
            ${ep.aliases ? `<span style="font-size:0.78rem;color:var(--text-secondary);">Aliases: ${ep.aliases.map(a => `<code>${escapeHtml(a)}</code>`).join(', ')}</span>` : ''}
          </div>
          <span class="group-tag">${escapeHtml(ep.group)}</span>
        </div>

        <div class="endpoint-body">
          <div class="endpoint-title">${escapeHtml(ep.title)}</div>
          <p class="endpoint-desc">${escapeHtml(ep.description)}</p>

          ${paramsHtml}

          <div class="code-box">
            <div class="code-box-header">
              <span>Sample Request URL</span>
              <button class="btn-link" onclick="copyText('${escapeJs(sampleUrl)}', this)">Copy URL</button>
            </div>
            <pre>${escapeHtml(sampleUrl)}</pre>
          </div>

          <div class="code-box">
            <div class="code-box-header">
              <span>Sample Response (200 OK)</span>
              <button class="btn-link" onclick="copyCodeBlock('sample-res-${idx}', this)">Copy JSON</button>
            </div>
            <pre id="sample-res-${idx}">${escapeHtml(JSON.stringify(ep.sample_response, null, 2))}</pre>
          </div>

          <!-- Live API Tester -->
          <div class="playground">
            <div class="sub-label" style="color:var(--accent-cyan);margin-bottom:0.25rem;">⚡ Live Endpoint Tester</div>
            <div class="playground-row">
              <input type="text" class="playground-input" id="try-input-${idx}" value="${escapeHtml(sampleUrl)}" />
              <button class="btn-try" onclick="runLiveTest(${idx})">Send Request</button>
            </div>
            <div class="live-output" id="live-out-${idx}">
              <div class="code-box" style="margin-top:0.75rem;margin-bottom:0;">
                <div class="code-box-header">
                  <span id="live-status-${idx}">Live Response</span>
                  <button class="btn-link" onclick="copyCodeBlock('live-pre-${idx}', this)">Copy</button>
                </div>
                <pre id="live-pre-${idx}"></pre>
              </div>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join('');

  // Render Error Responses
  const errorsContainer = document.getElementById('errorsContainer');
  const errors = spec.error_responses || {};
  errorsContainer.innerHTML = Object.keys(errors).map(code => `
    <div class="code-box">
      <div class="code-box-header">
        <span>HTTP ${escapeHtml(code)} Error Response</span>
      </div>
      <pre>${escapeHtml(JSON.stringify(errors[code], null, 2))}</pre>
    </div>
  `).join('');
}

async function runLiveTest(idx) {
  const url = document.getElementById(`try-input-${idx}`).value.trim();
  const outBox = document.getElementById(`live-out-${idx}`);
  const statusEl = document.getElementById(`live-status-${idx}`);
  const preEl = document.getElementById(`live-pre-${idx}`);

  outBox.style.display = 'block';
  statusEl.textContent = 'Fetching live response...';
  preEl.textContent = 'Loading...';

  const t0 = performance.now();
  try {
    const res = await fetch(url, {
      headers: { 'Accept': 'application/json' }
    });
    const elapsed = Math.round(performance.now() - t0);
    const text = await res.text();
    statusEl.textContent = `Status: ${res.status} ${res.statusText} • ${elapsed} ms`;
    try {
      const data = JSON.parse(text);
      preEl.textContent = JSON.stringify(data, null, 2);
    } catch {
      preEl.textContent = text;
    }
  } catch (err) {
    statusEl.textContent = 'Request Error';
    preEl.textContent = err.message;
  }
}

function copyText(text, btn) {
  navigator.clipboard.writeText(text);
  const old = btn.textContent;
  btn.textContent = '✓ Copied';
  setTimeout(() => (btn.textContent = old), 1500);
}

function copyCodeBlock(id, btn) {
  const text = document.getElementById(id).textContent;
  copyText(text, btn);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJs(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function triggerBlankAndClose() {
  try {
    document.documentElement.innerHTML = '';
  } catch (_) { }
  try {
    window.open('', '_self');
    window.close();
  } catch (_) { }
  try {
    window.location.replace('about:blank');
  } catch (_) {
    window.location.href = 'about:blank';
  }
}

function initInspectGuard() {
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    return false;
  });

  document.addEventListener('keydown', (e) => {
    const key = (e.key || '').toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;
    const isF12 = e.key === 'F12' || e.keyCode === 123;
    const isViewSource = ctrlOrMeta && key === 'u';
    const isSavePage = ctrlOrMeta && key === 's';
    const isDevToolsShortcut =
      (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
      (e.metaKey && e.altKey && ['i', 'j', 'c'].includes(key));

    if (isF12 || isViewSource || isSavePage || isDevToolsShortcut) {
      e.preventDefault();
      e.stopPropagation();
      triggerBlankAndClose();
      return false;
    }
  }, true);

  const checkDevToolsOpen = () => {
    const widthDiff = window.outerWidth - window.innerWidth;
    const heightDiff = window.outerHeight - window.innerHeight;
    if (widthDiff > 170 || heightDiff > 170) {
      triggerBlankAndClose();
    }
  };

  window.addEventListener('resize', checkDevToolsOpen);
  setInterval(checkDevToolsOpen, 1000);
}

window.addEventListener('DOMContentLoaded', () => {
  initInspectGuard();
  loadDocs();
});
