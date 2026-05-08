'use strict';

// ───────── api client ─────────

const apiKeyInput = document.getElementById('api-key');
apiKeyInput.value = localStorage.getItem('apiKey') || '';
apiKeyInput.addEventListener('change', () => {
  localStorage.setItem('apiKey', apiKeyInput.value);
});

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (apiKeyInput.value) headers['X-Api-Key'] = apiKeyInput.value;
  const res = await fetch(path, { ...opts, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${res.status} ${res.statusText}: ${text}`);
  }
  return res.json();
}

// ───────── tabs ─────────

document.querySelectorAll('nav.tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('nav.tabs button').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    document.getElementById(`tab-${tab}`).classList.add('active');
    if (tab === 'requests') loadRequests();
    if (tab === 'slots') loadSlots();
    if (tab === 'events') loadEvents();
  });
});

// ───────── helpers ─────────

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function fmtTime(s) {
  if (!s) return '';
  return s.replace('T', ' ').replace(/\.\d+Z?$/, '');
}

function shortUrl(url) {
  try {
    const u = new URL(url);
    return u.pathname.replace(/^\/rdvpref\/reservation\//, '');
  } catch { return url; }
}

function profileSummary(p) {
  if (!p) return '';
  const parts = [];
  if (p.firstName || p.lastName) parts.push(`${p.firstName || ''} ${p.lastName || ''}`.trim());
  if (p.email) parts.push(p.email);
  return escapeHtml(parts.join(' · '));
}

function filtersSummary(f) {
  if (!f) return '';
  const parts = [];
  if (f.dateFrom || f.dateTo) parts.push(`${f.dateFrom || '…'} → ${f.dateTo || '…'}`);
  if (f.days?.length) {
    const names = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
    parts.push(f.days.map((d) => names[d]).join(','));
  }
  if (f.timeSlots?.length) parts.push(f.timeSlots.map((t) => `${t.from}–${t.to}`).join(', '));
  return escapeHtml(parts.join(' · '));
}

// ───────── stats / counts ─────────

async function loadCounts() {
  try {
    const { counts } = await api('/api/stats');
    const el = document.getElementById('counts');
    el.innerHTML = ['pending','booking','booked','failed','cancelled']
      .map((k) => `<span>${k}: <b>${counts[k] || 0}</b></span>`).join('');
  } catch (e) { /* silent */ }
}

// ───────── requests ─────────

async function loadRequests() {
  const status = document.getElementById('filter-status').value;
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const { requests } = await api(`/api/requests${qs}`);
  const tbody = document.querySelector('#requests-table tbody');
  if (!requests.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="muted">Заявок нет.</td></tr>';
  } else {
    tbody.innerHTML = requests.map((r) => `
      <tr>
        <td>${r.id}</td>
        <td><span class="status ${r.status}">${r.status}</span></td>
        <td><code>${escapeHtml(shortUrl(r.prefectureUrl))}</code></td>
        <td>${profileSummary(r.profile)}</td>
        <td>${filtersSummary(r.filters)}</td>
        <td>${r.autoSubmit ? '✓' : ''}</td>
        <td>${r.attempts}/${r.maxAttempts}</td>
        <td>${escapeHtml(r.bookedSlot || '')}</td>
        <td class="muted">${escapeHtml(r.lastError || '')}</td>
        <td>${r.status === 'pending' || r.status === 'booking'
              ? `<button class="secondary danger" data-cancel="${r.id}">Отмена</button>` : ''}</td>
      </tr>
    `).join('');
    tbody.querySelectorAll('[data-cancel]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm(`Отменить заявку #${b.dataset.cancel}?`)) return;
        await api(`/api/requests/${b.dataset.cancel}`, { method: 'DELETE' });
        loadRequests(); loadCounts();
      }));
  }
  loadCounts();
}

document.getElementById('refresh-requests').addEventListener('click', loadRequests);
document.getElementById('filter-status').addEventListener('change', loadRequests);

// ───────── slots ─────────

async function loadSlots() {
  const url = document.getElementById('slots-url').value.trim();
  const qs = url ? `?url=${encodeURIComponent(url)}` : '';
  const { snapshots } = await api(`/api/slots${qs}`);
  const tbody = document.querySelector('#slots-table tbody');
  if (!snapshots.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">Снимков нет.</td></tr>';
    return;
  }
  tbody.innerHTML = snapshots.map((s) => {
    const slotsText = s.slots.length === 0 ? '—'
      : s.slots.slice(0, 8).map((sl) => `${sl.date || ''} ${sl.time || ''}`).join(', ')
        + (s.slots.length > 8 ? ` … (+${s.slots.length - 8})` : '');
    const matched = s.matchedRequestIds?.length
      ? s.matchedRequestIds.map((id) => `#${id}`).join(', ') : '';
    return `<tr>
      <td>${fmtTime(s.observedAt)}</td>
      <td><code>${escapeHtml(shortUrl(s.prefectureUrl))}</code></td>
      <td>${s.slotsCount}</td>
      <td>${escapeHtml(slotsText)}</td>
      <td>${escapeHtml(matched)}</td>
      <td class="muted">${s.durationMs ?? ''}</td>
    </tr>`;
  }).join('');
}

document.getElementById('refresh-slots').addEventListener('click', loadSlots);

// ───────── events ─────────

async function loadEvents() {
  const level = document.getElementById('filter-level').value;
  const qs = level ? `?level=${encodeURIComponent(level)}` : '';
  const { events } = await api(`/api/events${qs}`);
  const tbody = document.querySelector('#events-table tbody');
  if (!events.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="muted">Событий нет.</td></tr>';
    return;
  }
  tbody.innerHTML = events.map((e) => `
    <tr>
      <td>${fmtTime(e.createdAt)}</td>
      <td><span class="level ${e.level}">${e.level}</span></td>
      <td><code>${escapeHtml(e.type)}</code></td>
      <td>${e.requestId ? `#${e.requestId}` : ''}</td>
      <td>${escapeHtml(e.message || '')}</td>
    </tr>
  `).join('');
}

document.getElementById('refresh-events').addEventListener('click', loadEvents);
document.getElementById('filter-level').addEventListener('change', loadEvents);

// ───────── create form ─────────

const form = document.getElementById('create-form');
form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const result = document.getElementById('create-result');
  result.className = '';
  result.textContent = '…';
  try {
    const fd = new FormData(form);
    const profile = {};
    for (const k of ['firstName','lastName','email','phone','birthDate','birthPlace',
                     'address','postalCode','city','passport','visa','agdref']) {
      const v = fd.get(k);
      if (v) profile[k] = v;
    }
    const filters = {};
    if (fd.get('dateFrom')) filters.dateFrom = fd.get('dateFrom');
    if (fd.get('dateTo'))   filters.dateTo   = fd.get('dateTo');
    const days = fd.getAll('days').map(Number);
    if (days.length) filters.days = days;
    const tsRaw = (fd.get('timeSlots') || '').toString().trim();
    if (tsRaw) {
      filters.timeSlots = tsRaw.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
        const [from, to] = line.split('-').map((s) => s.trim());
        return { from, to };
      });
    }
    const body = {
      prefectureUrl: fd.get('prefectureUrl'),
      profile,
      filters,
      autoSubmit: fd.get('autoSubmit') === 'on',
      maxAttempts: Number(fd.get('maxAttempts')) || 5,
      telegramChatId: fd.get('telegramChatId') || null,
    };
    const { request } = await api('/api/requests', {
      method: 'POST', body: JSON.stringify(body),
    });
    result.className = 'ok';
    result.textContent = `Создана заявка #${request.id}`;
    form.reset();
    loadCounts();
  } catch (e) {
    result.className = 'err';
    result.textContent = e.message;
  }
});

// ───────── boot ─────────

loadRequests();
setInterval(loadCounts, 10_000);
