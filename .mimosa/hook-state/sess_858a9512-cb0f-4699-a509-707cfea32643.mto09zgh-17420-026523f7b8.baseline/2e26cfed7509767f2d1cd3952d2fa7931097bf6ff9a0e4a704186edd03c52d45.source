/**
 * z.ai Coding Plan dashboard frontend (multi-key / D1 mode).
 *
 * - GET  /api/dashboard   → per-key usage snapshot (main refresh source)
 * - GET  /api/keys        → list keys
 * - POST /api/keys        → add key
 * - PATCH/DELETE /api/keys/:id
 *
 * All key-management endpoints require header `x-access-password`.
 * Password is persisted in localStorage (not sessionStorage) for convenience.
 */
(function () {
  'use strict';

  const REFRESH_INTERVAL_MS = 60_000;
  let autoTimer = null;
  let countdownTimers = [];
  let autoEnabled = true;

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const dashboardEl = $('dashboard');
  const rawOutput = $('raw-output');
  const lastUpdated = $('last-updated');
  const refreshState = $('refresh-state');
  const refreshBtn = $('refresh-btn');
  const autoBtn = $('auto-btn');
  const manageBtn = $('manage-btn');
  const banner = $('banner');
  const toastEl = $('toast');

  // ---------- Auth (access password) ----------
  function getAccessPassword() {
    return localStorage.getItem('zai_access_password') || '';
  }
  function setAccessPassword(pw) {
    localStorage.setItem('zai_access_password', pw);
  }
  function authHeaders(extra = {}) {
    const pw = getAccessPassword();
    const h = { ...extra };
    if (pw) h['x-access-password'] = pw;
    return h;
  }

  async function apiFetch(url, opts = {}) {
    const res = await fetch(url, { ...opts, headers: authHeaders(opts.headers) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      // Wrong/missing password → show auth modal (caller stops).
      showAuthModal(true);
      const err = new Error('Unauthorized');
      err.code = 'AUTH';
      throw err;
    }
    if (res.status === 403 && data && !data.passwordRequired && data.hint && data.hint.includes('ACCESS_PASSWORD')) {
      // Server has no password configured at all.
      showBanner('danger', '服务器未配置 ACCESS_PASSWORD', data.hint);
      const err = new Error('Not configured');
      err.code = 'NO_PASSWORD';
      throw err;
    }
    return { ok: res.ok, status: res.status, data };
  }

  // ---------- Banner ----------
  function showBanner(type, title, msg) {
    banner.className = `banner ${type}`;
    banner.innerHTML = `<strong>${escapeHtml(title)}</strong>${msg ? `<span>${escapeHtml(msg)}</span>` : ''}`;
    banner.classList.remove('hidden');
  }
  function hideBanner() {
    banner.classList.add('hidden');
  }

  // ---------- Auth modal ----------
  const authModal = $('auth-modal');
  const authInput = $('auth-input');
  const authSubmit = $('auth-submit');
  const authError = $('auth-error');

  function showAuthModal(isError) {
    authModal.classList.remove('hidden');
    authInput.value = getAccessPassword();
    if (isError) {
      authError.textContent = '密码错误，请重新输入。';
      authError.classList.remove('hidden');
    } else {
      authError.classList.add('hidden');
    }
    setTimeout(() => authInput.focus(), 0);
  }
  function hideAuthModal() {
    authModal.classList.add('hidden');
    authError.classList.add('hidden');
  }

  // Unified submit: verify → on success persist password, close modal, refresh.
  async function submitAuth() {
    const pw = authInput.value;
    // Temporarily use the entered password for this verification request
    // WITHOUT persisting it yet (only persist once it's confirmed valid).
    const prevPw = getAccessPassword();
    setAccessPassword(pw);
    authError.classList.add('hidden');
    hideBanner();
    authSubmit.disabled = true;
    authSubmit.textContent = '验证中…';
    try {
      // Verify against the keys/direct endpoint (password-gated, lightweight).
      const { ok, data } = await apiFetch('/api/keys/direct');
      if (!ok) throw new Error(data.error || '验证失败');
      hideAuthModal();
      await refresh(); // unified chain: direct z.ai → backend fallback
    } catch (err) {
      // Verification failed → revert to the previously stored password (if any)
      // so a bad password isn't silently persisted.
      if (prevPw) setAccessPassword(prevPw);
      else localStorage.removeItem('zai_access_password');
      // 401 → apiFetch already re-showed the modal with an error.
      if (err.code === 'AUTH' || err.code === 'NO_PASSWORD') return;
      authError.textContent = err.message;
      authError.classList.remove('hidden');
    } finally {
      authSubmit.disabled = false;
      authSubmit.textContent = '进入';
    }
  }
  authSubmit.addEventListener('click', submitAuth);
  authInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAuth(); });

  // ---------- Toast ----------
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => {
      toastEl.classList.remove('show');
      toastEl.classList.add('hidden');
    }, 2600);
  }

  // ---------- Generic dialog (replaces native prompt/confirm) ----------
  const dialogModal = $('dialog-modal');
  const dialogTitle = $('dialog-title');
  const dialogMsg = $('dialog-message');
  const dialogFieldWrap = $('dialog-field-wrap');
  const dialogLabel = $('dialog-label');
  const dialogInput = $('dialog-input');
  const dialogErr = $('dialog-error');
  const dialogConfirm = $('dialog-confirm');
  const dialogCancel = $('dialog-cancel');
  const dialogClose = $('dialog-close');
  let dialogResolver = null;

  /**
   * openDialog(opts) → Promise<string|true|null>
   *  - {title, message, label, placeholder, value, confirmText, isPassword}
   *  - If no label/input → confirm-style, resolves true on confirm.
   *  - Resolves null on cancel/close.
   */
  function openDialog(opts) {
    return new Promise((resolve) => {
      dialogTitle.textContent = opts.title || '提示';
      dialogConfirm.textContent = opts.confirmText || '确定';

      // Message block
      if (opts.message) {
        dialogMsg.textContent = opts.message;
        dialogMsg.classList.remove('hidden');
      } else {
        dialogMsg.classList.add('hidden');
      }

      // Input block
      if (opts.label) {
        dialogLabel.textContent = opts.label;
        dialogInput.placeholder = opts.placeholder || '';
        dialogInput.value = opts.value != null ? opts.value : '';
        dialogInput.type = opts.isPassword ? 'password' : 'text';
        dialogFieldWrap.classList.remove('hidden');
      } else {
        dialogFieldWrap.classList.add('hidden');
      }
      dialogErr.classList.add('hidden');

      dialogModal.classList.remove('hidden');
      const focusEl = opts.label ? dialogInput : dialogConfirm;
      setTimeout(() => focusEl.focus(), 0);

      dialogResolver = (val) => {
        dialogModal.classList.add('hidden');
        dialogResolver = null;
        resolve(val);
      };
    });
  }
  function closeDialog(val) { if (dialogResolver) dialogResolver(val); }
  dialogConfirm.addEventListener('click', () => {
    if (!dialogFieldWrap.classList.contains('hidden')) {
      closeDialog(dialogInput.value);
    } else {
      closeDialog(true);
    }
  });
  dialogCancel.addEventListener('click', () => closeDialog(null));
  dialogClose.addEventListener('click', () => closeDialog(null));
  dialogInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') dialogConfirm.click(); });
  dialogModal.addEventListener('click', (e) => { if (e.target === dialogModal) closeDialog(null); });

  // ---------- Helpers ----------
  function fmtTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  // Format a timestamp (epoch ms or ISO) as a full local date+time, e.g.
  // "07-16 15:32". Pass `true` to include seconds ("07-16 15:32:45").
  function fmtDateTime(ts, withSeconds = false) {
    if (ts == null) return '';
    const d = new Date(ts);
    if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    const base = `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    return withSeconds ? `${base}:${p(d.getSeconds())}` : base;
  }
  // z.ai returns `percentage` as an integer 0-100 (e.g. 1 means 1%, 92 means 92%).
  // We only treat a value as a FRACTION (0-1) when it is strictly between 0 and 1
  // AND non-integer (e.g. 0.92 → 92%). A bare `1` means 1%, NOT 100%.
  function toPercent(v) {
    if (v == null) return null;
    if (typeof v === 'number') {
      if (v > 0 && v < 1 && !Number.isInteger(v)) return v * 100;
      return v;
    }
    if (typeof v === 'string') {
      const n = parseFloat(v.replace('%', '').trim());
      if (!isNaN(n)) {
        if (n > 0 && n < 1 && !Number.isInteger(n)) return n * 100;
        return n;
      }
    }
    return null;
  }
  function levelClass(pct) {
    if (pct == null) return '';
    if (pct >= 90) return 'crit';
    if (pct >= 70) return 'warn';
    return '';
  }
  function clearCountdowns() {
    countdownTimers.forEach(clearInterval);
    countdownTimers = [];
  }
  function startCountdown(el, target) {
    if (!target || isNaN(new Date(target))) { el.textContent = '—'; return; }
    const tgt = new Date(target).getTime();
    const tick = () => {
      const ms = tgt - Date.now();
      if (ms <= 0) { el.textContent = '已可重置'; return; }
      const s = Math.floor(ms / 1000);
      const h = String(Math.floor(s / 3600)).padStart(2, '0');
      const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const sec = String(s % 60).padStart(2, '0');
      el.textContent = `${h}:${m}:${sec}`;
    };
    tick();
    countdownTimers.push(setInterval(tick, 1000));
  }
  function fmtNum(v) {
    if (v == null) return null;
    const n = typeof v === 'number' ? v : parseFloat(v);
    if (isNaN(n)) return null;
    return n.toLocaleString();
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  // ---------- Dashboard rendering ----------
  function renderDashboard(data) {
    clearCountdowns();
    const keys = (data && data.keys) || [];
    if (!keys.length) {
      dashboardEl.innerHTML = `
        <div class="empty-hint">
          <p>暂无 key。点击右上角 <b>⚙ 管理 Key</b> 添加你的 z.ai token 开始监控。</p>
        </div>`;
      return;
    }
    dashboardEl.innerHTML = keys.map(renderKeyGroup).join('');
    // Wire up countdowns.
    keys.forEach((k) => {
      const limits = (k.usage && k.usage.quota && k.usage.quota.limits) || [];
      limits.forEach((lim, i) => {
        const el = document.getElementById(`cd-${k.id}-${i}`);
        if (el) startCountdown(el, lim.resetAt);
      });
    });
    // Render trend charts (no-op if Chart.js is unavailable).
    renderTrendCharts(data);
  }

  function renderKeyGroup(k) {
    const errBlock = k.error
      ? `<div class="group-error">查询失败：${escapeHtml(k.error)}</div>`
      : '';

    if (!k.usage) {
      return `
        <section class="key-group">
          <div class="group-head">
            <h2>${escapeHtml(k.name)}</h2>
            <span class="group-meta">${escapeHtml(k.baseUrl || '')}</span>
          </div>
          ${errBlock}
        </section>`;
    }

    const limits = (k.usage.quota && k.usage.quota.limits) || [];
    const quotaError = k.usage.quota && k.usage.quota.error
      ? `<div class="card-error">${escapeHtml(k.usage.quota.error)}</div>` : '';

    const cards = limits.length
      ? limits.map((lim, i) => renderCard(k.id, i, lim)).join('')
      : `<div class="card-empty">${quotaError || '<span class="muted">未返回配额窗口（可能 token 无效或字段格式变化）。</span>'}</div>`;

    return `
      <section class="key-group">
        <div class="group-head">
          <h2>${escapeHtml(k.name)}</h2>
          <span class="group-meta">${escapeHtml(k.baseUrl || '')}</span>
        </div>
        ${errBlock}
        <div class="cards">${cards}</div>
        <div class="panels">
          <div class="panel">
            <div class="panel-head"><h3>模型用量</h3><span class="range-label">近 ${data_hoursLabel(k.usage.range)}h</span></div>
            <div class="table-wrap"><table><thead><tr><th>模型</th><th class="num">Token</th></tr></thead>${renderModelTable(k.usage.modelUsage)}</table></div>
          </div>
          <div class="panel">
            <div class="panel-head"><h3>工具 / MCP</h3><span class="range-label">本月</span></div>
            <div class="table-wrap"><table><thead><tr><th>工具</th><th class="num">调用</th></tr></thead>${renderToolTable(k.usage.toolUsage)}</table></div>
          </div>
        </div>
        <div class="panel chart-panel" id="chart-panel-${escapeHtml(k.id)}">
          <div class="panel-head"><h3>Token 用量趋势</h3><span class="range-label">近 ${data_hoursLabel(k.usage.range)}h · 每小时</span></div>
          <div class="chart-wrap"><canvas id="trend-${escapeHtml(k.id)}"></canvas></div>
        </div>
      </section>`;
  }
  function data_hoursLabel(range) { return (range && range.hours) || 24; }

  // ---- Trend chart: hourly token usage from modelUsage.x_time / tokensUsage ----
  const chartInstances = {}; // track Chart.js instances for cleanup/re-render

  function renderTrendCharts(data) {
    if (typeof window.Chart !== 'function') {
      // Chart.js failed to load → hide all chart panels gracefully.
      document.querySelectorAll('.chart-panel').forEach((p) => (p.style.display = 'none'));
      return;
    }
    (data.keys || []).forEach((k) => {
      const canvas = document.getElementById(`trend-${k.id}`);
      if (!canvas) return;
      const mu = k.usage && k.usage.modelUsage;
      if (!mu || mu.error) return;
      const labels = mu.x_time || [];
      const values = mu.tokensUsage || [];
      if (!labels.length || !values.length) return;

      // Destroy previous instance before re-rendering (auto-refresh).
      if (chartInstances[k.id]) { chartInstances[k.id].destroy(); delete chartInstances[k.id]; }

      chartInstances[k.id] = new window.Chart(canvas, {
        type: 'bar',
        data: {
          labels: labels.map((t) => String(t).slice(5)), // "MM-DD HH:MM" → drop year
          datasets: [{
            label: 'Token / 小时',
            data: values,
            backgroundColor: 'rgba(0, 255, 65, 0.5)',
            borderColor: 'rgba(0, 255, 65, 1)',
            borderWidth: 1,
            borderRadius: 0,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#000000',
              borderColor: '#00ff41',
              borderWidth: 1,
              titleColor: '#ffb000',
              bodyColor: '#00ff41',
              callbacks: { label: (ctx) => fmtNum(ctx.parsed.y) + ' tokens' },
            },
          },
          scales: {
            x: { ticks: { color: '#2d7a3d', maxTicksLimit: 12, autoSkip: true }, grid: { display: false } },
            y: {
              ticks: {
                color: '#2d7a3d',
                callback: (v) => (v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v),
              },
              grid: { color: 'rgba(0,255,65,0.08)' },
              beginAtZero: true,
            },
          },
        },
      });
    });
  }
  // ---- Detail-table extraction, tailored to z.ai's real payload shapes ----

  /** Extract per-model rows from modelUsage.
   *  The ACTUAL tokens used within the query range live in
   *  `modelDataList[].tokensUsage[]` (hourly series) — summing them gives the
   *  real usage. `modelSummaryList[].totalTokens` is a DIFFERENT scope
   *  (billing-cycle/cumulative) and does NOT match the queried range, so it's
   *  only a fallback. z.ai provides NO per-model call count at all; the only
   *  call count is the aggregate `totalUsage.totalModelCallCount`. */
  function extractModelRows(data) {
    if (!data || data.error) return { rows: [], totals: null };

    const sumArr = (arr) => (Array.isArray(arr) ? arr.reduce((s, v) => s + (Number(v) || 0), 0) : null);

    // Prefer modelDataList: per-model hourly series → sum = usage in range.
    const dataList = data.modelDataList || [];
    const summaryList = data.modelSummaryList || [];
    const list = dataList.length ? dataList : summaryList;

    const rows = list.map((m) => {
      let tokens;
      if (Array.isArray(m.tokensUsage)) {
        tokens = sumArr(m.tokensUsage);            // actual usage in range
      } else {
        tokens = m.usageTokens ?? m.rangeTokens ?? null; // explicit range fields if any
      }
      return {
        name: m.modelName || m.name || '—',
        tokens,
        sortOrder: m.sortOrder,
      };
    });
    const t = data.totalUsage || {};
    const tokenSum = rows.reduce((s, r) => s + (Number(r.tokens) || 0), 0);
    return {
      rows,
      totals: {
        // Prefer z.ai's own range total; fall back to our per-row sum.
        tokens: t.totalTokensUsage ?? (rows.length ? tokenSum : null),
        calls: t.totalModelCallCount ?? null,
      },
    };
  }

  /** Extract per-tool rows from toolUsage. z.ai returns `toolSummaryList`
   *  with {toolName/toolNameI18n, toolCode, totalUsageCount, sortOrder}. */
  function extractToolRows(data) {
    if (!data || data.error) return { rows: [], totals: null };
    const list = data.toolSummaryList || data.toolDataList || [];
    const rows = list.map((t) => ({
      name: t.toolNameI18n || t.toolName || t.toolCode || '—',
      calls: t.totalUsageCount ?? t.totalUsage ?? t.usage,
      sortOrder: t.sortOrder,
    }));
    const tu = data.totalUsage || {};
    const totalCalls = tu.totalSearchMcpCount ?? (tu.totalNetworkSearchCount != null || tu.totalWebReadMcpCount != null
      ? (tu.totalNetworkSearchCount || 0) + (tu.totalWebReadMcpCount || 0) + (tu.totalZreadMcpCount || 0)
      : null);
    return { rows, totals: { calls: totalCalls } };
  }

  /** Render a model-usage table body + optional totals footer.
   *  Two columns: 模型 / Token (z.ai provides NO per-model call count,
   *  only token). The aggregate call count goes into the totals footer. */
  function renderModelTable(data) {
    const { rows, totals } = extractModelRows(data);
    if (!rows.length) {
      const failed = !data || data.error;
      const msg = failed ? `查询失败：${escapeHtml(String(data && data.error).slice(0, 80))}` : '该时段无模型调用';
      return `<tbody><tr class="empty-row"><td colspan="2">${msg}</td></tr></tbody>`;
    }
    const body = rows.map((r) => {
      const tokens = r.tokens != null ? fmtNum(r.tokens) : '—';
      return `<tr><td>${escapeHtml(r.name)}</td><td class="num">${escapeHtml(tokens)}</td></tr>`;
    }).join('');
    const foot = totals && totals.tokens != null
      ? `<tfoot><tr class="totals-row">
           <td>合计 ${totals.calls != null ? `<span class="calls-note">（共 ${escapeHtml(fmtNum(totals.calls))} 次调用）</span>` : ''}</td>
           <td class="num">${escapeHtml(fmtNum(totals.tokens))}</td>
         </tr></tfoot>`
      : '';
    return `<tbody>${body}</tbody>${foot}`;
  }

  /** Render a tool-usage table body + optional totals footer. */
  function renderToolTable(data) {
    const { rows, totals } = extractToolRows(data);
    if (!rows.length) {
      const failed = !data || data.error;
      const msg = failed ? `查询失败：${escapeHtml(String(data && data.error).slice(0, 80))}` : '该时段无 MCP 调用';
      return `<tbody><tr class="empty-row"><td colspan="2">${msg}</td></tr></tbody>`;
    }
    const body = rows.map((r) => {
      const calls = r.calls != null ? fmtNum(r.calls) : '—';
      return `<tr><td>${escapeHtml(r.name)}</td><td class="num">${escapeHtml(calls)}</td></tr>`;
    }).join('');
    const foot = totals && totals.calls != null
      ? `<tfoot><tr class="totals-row"><td>合计</td><td class="num">${escapeHtml(fmtNum(totals.calls))}</td></tr></tfoot>`
      : '';
    return `<tbody>${body}</tbody>${foot}`;
  }

  function renderCard(keyId, idx, lim) {
    const pct = toPercent(lim.percentage);
    const cls = levelClass(pct);
    const pctText = pct == null ? '—' : `${pct.toFixed(1)}<span class="unit">%</span>`;
    const remaining = pct == null ? '' : `剩余 ${(100 - pct).toFixed(1)}%`;

    let metaRight = '';
    if (lim.type === 'TIME_LIMIT') {
      const cur = fmtNum(lim.currentValue);
      const tot = fmtNum(lim.total);
      metaRight = cur != null && tot != null ? `${cur} / ${tot}` : '';
    } else if (lim.type === 'TOKENS_LIMIT') {
      metaRight = '5 小时窗口';
    }

    // Reset block: live countdown on one row, the exact reset moment below it.
    const resetMoment = fmtDateTime(lim.resetAt, true);
    const resetLine = lim.resetAt
      ? `<div class="reset-countdown">
           <span>距离重置</span>
           <span class="countdown" id="cd-${keyId}-${idx}">—</span>
         </div>
         <div class="reset-at">重置时间：${escapeHtml(resetMoment)}</div>`
      : (lim.type === 'TOKENS_LIMIT'
          ? `<div class="reset-countdown"><span>重置</span><span class="countdown" style="color:var(--text-muted)">5h 滚动窗口</span></div>`
          : '');

    return `
      <div class="card">
        <div class="card-head"><span class="card-label">${escapeHtml(lim.label || lim.type || '配额')}</span><span class="card-sub">${escapeHtml(lim.type || '')}</span></div>
        <div class="percent">${pctText}</div>
        <div class="bar"><div class="bar-fill ${cls}" style="width:${pct == null ? 0 : Math.min(pct, 100)}%"></div></div>
        <div class="card-meta"><span>${remaining}</span><span>${escapeHtml(metaRight)}</span></div>
        ${resetLine}
      </div>`;
  }

  // ---------- Direct mode: browser queries z.ai itself ----------
  // The browser's real UA/TLS fingerprint passes z.ai's WAF, which 405s the
  // same requests made from Cloudflare Workers. Flow:
  //   1. GET /api/keys/direct  (password-gated) → decrypted tokens
  //   2. Browser fetches z.ai quota/model/tool usage per key directly
  //   3. If CORS/network blocks everything → fall back to /api/dashboard
  // Tokens NEVER hit the rendered dashboard — only z.ai API calls.

  function zaiRangeLastHours(hours) {
    const end = new Date();
    const start = new Date(end.getTime() - hours * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    const fmt = (d) =>
      `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
      `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    return { startTime: fmt(start), endTime: fmt(end) };
  }

  /** Month-to-date range (1st of current month 00:00:00 → now). MCP quota
   *  resets monthly, so the tool-usage detail table must match that window. */
  function zaiRangeMonthToDate() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const p = (n) => String(n).padStart(2, '0');
    const fmt = (d) =>
      `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
      `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    return { startTime: fmt(start), endTime: fmt(now) };
  }

  async function zaiCall(baseUrl, token, path, query, label) {
    const url = new URL(baseUrl);
    url.pathname = path;
    if (query) for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    let res;
    try {
      res = await fetch(url.toString(), {
        headers: { Authorization: token, 'Content-Type': 'application/json' },
      });
    } catch {
      // CORS / network failure — normalize shape.
      const err = new Error(`[${label}] blocked (CORS or network)`);
      err.status = 0;
      throw err;
    }
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`[${label}] HTTP ${res.status}: ${text.slice(0, 120)}`);
      err.status = res.status;
      throw err;
    }
    try {
      const json = JSON.parse(text);
      return json.data !== undefined ? json.data : json;
    } catch {
      return { _raw: text };
    }
  }

  /** Mirror of backend pickReset(): z.ai uses `nextResetTime` (epoch ms). */
  function pickReset(item) {
    const candidates = ['nextResetTime', 'resetAt', 'resetTime', 'reset_at', 'resetTimestamp', 'expiresAt', 'windowEnd'];
    for (const key of candidates) if (item && item[key] != null) return item[key];
    const nested = (item && (item.window || item.limit || item.period)) || {};
    for (const key of candidates) if (nested[key] != null) return nested[key];
    return null;
  }

  function normalizeQuotaLimits(limits) {
    return (limits || []).map((item) => {
      const type = item.type || item.limitType || '';
      if (type === 'TOKENS_LIMIT') {
        return { type, label: 'Token usage (5 Hour)', percentage: item.percentage, resetAt: pickReset(item), raw: item };
      }
      if (type === 'TIME_LIMIT') {
        return {
          type, label: 'MCP usage (1 Month)', percentage: item.percentage,
          currentValue: item.currentValue, total: item.usage,
          usageDetails: item.usageDetails, resetAt: pickReset(item), raw: item,
        };
      }
      return { type: type || 'UNKNOWN', label: type || 'Unknown limit', ...item };
    });
  }

  /** Query one key's three z.ai endpoints; shape matches backend fetchAllFor.
   *  model-usage → last `hours`; tool-usage → month-to-date (monthly quota). */
  async function fetchKeyUsageDirect(key, hours) {
    const range = zaiRangeLastHours(hours);
    const monthRange = zaiRangeMonthToDate();
    const safe = (p) =>
      p.then(
        (data) => ({ ok: true, data }),
        (err) => ({ ok: false, error: err.message, status: err.status || null })
      );
    const [quota, modelUsage, toolUsage] = await Promise.all([
      safe(zaiCall(key.baseUrl, key.token, '/api/monitor/usage/quota/limit', null, 'Quota limit')
        .then((d) => ({
          limits: normalizeQuotaLimits(d && d.limits ? d.limits : Array.isArray(d) ? d : []),
          raw: d,
        }))),
      safe(zaiCall(key.baseUrl, key.token, '/api/monitor/usage/model-usage',
        { startTime: range.startTime, endTime: range.endTime }, 'Model usage')),
      safe(zaiCall(key.baseUrl, key.token, '/api/monitor/usage/tool-usage',
        { startTime: monthRange.startTime, endTime: monthRange.endTime }, 'Tool usage')),
    ]);
    return {
      range: { startTime: range.startTime, endTime: range.endTime, hours },
      quota: quota.ok ? quota.data : { error: quota.error, status: quota.status },
      modelUsage: modelUsage.ok ? modelUsage.data : { error: modelUsage.error, status: modelUsage.status },
      toolUsage: toolUsage.ok ? toolUsage.data : { error: toolUsage.error, status: toolUsage.status },
    };
  }

  /**
   * Build the full dashboard payload from the browser.
   * Returns null when direct mode is impossible/pointless (no keys, decrypt
   * failures only); THROWS when keys exist but every z.ai call failed — the
   * caller treats that as "fall back to backend".
   */
  async function fetchDashboardDirect(hours = 24) {
    const { ok, data: kd } = await apiFetch('/api/keys/direct');
    if (!ok) throw new Error(kd.error || 'keys/direct failed');
    const keys = kd.keys || [];
    if (!keys.length) return { keys: [], hours, fetchedAt: new Date().toISOString() };

    const results = await Promise.all(
      keys.map(async (k) => {
        if (!k.token) {
          return { id: k.id, name: k.name, baseUrl: k.baseUrl, createdAt: null, error: k.error || 'no token', usage: null };
        }
        try {
          const usage = await fetchKeyUsageDirect(k, hours);
          return { id: k.id, name: k.name, baseUrl: k.baseUrl, createdAt: null, usage };
        } catch (err) {
          return { id: k.id, name: k.name, baseUrl: k.baseUrl, createdAt: null, error: err.message, usage: null };
        }
      })
    );

    const anyAlive = results.some((r) => r.usage && r.usage.quota && !r.usage.quota.error);
    if (!anyAlive) throw new Error('direct z.ai calls all failed');
    return { keys: results, hours, fetchedAt: new Date().toISOString() };
  }

  // ---------- Main refresh ----------
  const CACHE_KEY = 'zai_last_dashboard';

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }
  function writeCache(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* quota */ }
  }

  function renderSkeleton() {
    clearCountdowns();
    dashboardEl.innerHTML = `
      <section class="key-group">
        <div class="card skeleton-card"><div class="skeleton" style="width:40%"></div><div class="skeleton short"></div><div class="skeleton short" style="width:60%"></div></div>
      </section>`;
  }

  async function refresh() {
    refreshState.textContent = '刷新中…';

    // 1) Frontend-direct: browser queries z.ai with decrypted tokens.
    try {
      const data = await fetchDashboardDirect(24);
      refreshState.textContent = '';
      renderDashboard(data);
      writeCache(data);
      lastUpdated.textContent = '更新于 ' + fmtTime(data.fetchedAt);
      lastUpdated.removeAttribute('data-stale');
      lastUpdated.title = '';
      rawOutput.textContent = JSON.stringify(data, null, 2);
      return;
    } catch (directErr) {
      if (directErr.code === 'AUTH' || directErr.code === 'NO_PASSWORD') {
        refreshState.textContent = '';
        return; // modal/banner already shown by apiFetch
      }
      // Otherwise fall through to backend proxy.
    }

    // 2) Backend fallback: Workers query z.ai (may hit WAF 405).
    try {
      const { ok, data } = await apiFetch('/api/dashboard?hours=24');
      refreshState.textContent = '';
      if (!ok) { renderError(data); return; }
      renderDashboard(data);
      writeCache(data);
      lastUpdated.textContent = '更新于 ' + fmtTime(data.fetchedAt);
      lastUpdated.removeAttribute('data-stale');
      lastUpdated.title = '';
      rawOutput.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      refreshState.textContent = '';
      if (err.code === 'AUTH' || err.code === 'NO_PASSWORD') return; // handled
      renderError({ error: err.message, retryable: true });
      toast('刷新失败：' + err.message);
    }
  }

  /** Load cache first (marked stale), then refresh from network. */
  function loadWithCache() {
    const cached = readCache();
    if (cached && cached.keys) {
      renderDashboard(cached);
      lastUpdated.textContent = '缓存于 ' + fmtTime(cached.fetchedAt);
      lastUpdated.title = '正在从服务器获取最新数据…';
      lastUpdated.setAttribute('data-stale', '1');
      rawOutput.textContent = JSON.stringify(cached, null, 2);
    } else {
      renderSkeleton();
    }
    refresh();
  }

  function renderError(data) {
    const msg = (data && data.error) || '请求失败';
    const retry = data && data.retryable
      ? `<button class="btn btn-primary" onclick="location.reload()">重试</button>`
      : '';
    dashboardEl.innerHTML = `
      <div class="empty-hint">
        <p style="color:var(--red)">${escapeHtml(msg)}</p>
        ${retry}
      </div>`;
  }

  // ---------- Key management modal ----------
  const manageModal = $('manage-modal');
  const keyListEl = $('key-list');
  const addForm = $('add-key-form');
  const addErr = $('add-key-error');

  manageBtn.addEventListener('click', () => { manageModal.classList.remove('hidden'); loadKeyList(); });
  document.querySelectorAll('[data-close-manage]').forEach((b) =>
    b.addEventListener('click', () => manageModal.classList.add('hidden'))
  );

  async function loadKeyList() {
    keyListEl.innerHTML = '<p class="muted">加载中…</p>';
    try {
      const { ok, data } = await apiFetch('/api/keys');
      if (!ok) { keyListEl.innerHTML = `<p class="error-text">${escapeHtml(data.error || '加载失败')}</p>`; return; }
      renderKeyList(data.keys || []);
    } catch (err) {
      if (err.code === 'AUTH' || err.code === 'NO_PASSWORD') return;
      keyListEl.innerHTML = `<p class="error-text">${escapeHtml(err.message)}</p>`;
    }
  }

  function renderKeyList(keys) {
    if (!keys.length) { keyListEl.innerHTML = '<p class="muted">还没有添加任何 key。</p>'; return; }
    keyListEl.innerHTML = keys.map((k) => `
      <div class="key-row" data-id="${escapeHtml(k.id)}">
        <div class="key-info">
          <span class="key-name">${escapeHtml(k.name)}</span>
          <span class="key-url">${escapeHtml(k.baseUrl)}</span>
          <span class="key-id">id: ${escapeHtml(k.id.slice(0, 8))}…</span>
        </div>
        <div class="key-actions">
          <button class="btn btn-sm" data-act="rename" title="改名">改名</button>
          <button class="btn btn-sm" data-act="rotate" title="更换 token">换 Token</button>
          <button class="btn btn-sm btn-danger" data-act="delete" title="删除">删除</button>
        </div>
      </div>`).join('');
  }

  keyListEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const row = btn.closest('.key-row');
    const id = row.dataset.id;
    const act = btn.dataset.act;

    if (act === 'delete') {
      const confirmed = await openDialog({
        title: '删除 Key',
        message: '确定删除这个 key 吗？此操作不可恢复。',
        confirmText: '删除',
      });
      if (!confirmed) return;
      const { ok, data } = await apiFetch(`/api/keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (ok) { toast('已删除'); loadKeyList(); refresh(); }
      else toast('删除失败：' + (data.error || ''));
    } else if (act === 'rename') {
      const name = await openDialog({
        title: '改名',
        label: '新名称',
        placeholder: '例如：主号',
        value: row.querySelector('.key-name').textContent,
        confirmText: '保存',
      });
      if (name == null || !name.trim()) return;
      const { ok, data } = await apiFetch(`/api/keys/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim() })
      });
      if (ok) { toast('已改名'); loadKeyList(); refresh(); }
      else toast('改名失败：' + (data.error || ''));
    } else if (act === 'rotate') {
      const token = await openDialog({
        title: '更换 Token',
        label: '新 z.ai token',
        placeholder: '粘贴新的 ANTHROPIC_AUTH_TOKEN 值',
        isPassword: true,
        confirmText: '更新',
      });
      if (token == null || !token.trim()) return;
      const { ok, data } = await apiFetch(`/api/keys/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token.trim() })
      });
      if (ok) { toast('token 已更新'); refresh(); }
      else toast('更新失败：' + (data.error || ''));
    }
  });

  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    addErr.textContent = '';
    const name = $('k-name').value.trim();
    const token = $('k-token').value.trim();
    const baseUrl = $('k-baseurl').value.trim();
    if (!name || !token) { addErr.textContent = '名称和 token 不能为空'; return; }
    const submitBtn = addForm.querySelector('button[type=submit]');
    submitBtn.disabled = true; submitBtn.textContent = '添加中…';
    try {
      const { ok, data } = await apiFetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, token, baseUrl: baseUrl || undefined }),
      });
      if (ok) {
        $('k-name').value = ''; $('k-token').value = ''; $('k-baseurl').value = '';
        toast('已添加 key：' + name);
        loadKeyList();
        refresh();
      } else {
        addErr.textContent = data.error || '添加失败';
      }
    } catch (err) {
      if (err.code !== 'AUTH' && err.code !== 'NO_PASSWORD') addErr.textContent = err.message;
    } finally {
      submitBtn.disabled = false; submitBtn.textContent = '＋ 添加';
    }
  });

  // ---------- Auto refresh ----------
  function setAuto(on) {
    autoEnabled = on;
    if (on) {
      autoBtn.textContent = '⏸ 自动';
      autoBtn.classList.remove('is-off');
      if (autoTimer) clearInterval(autoTimer);
      autoTimer = setInterval(refresh, REFRESH_INTERVAL_MS);
    } else {
      autoBtn.textContent = '▶ 自动';
      autoBtn.classList.add('is-off');
      if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    }
  }
  refreshBtn.addEventListener('click', () => refresh());
  autoBtn.addEventListener('click', () => setAuto(!autoEnabled));

  // ---------- Boot ----------
  // If a password is stored, render cached data immediately, then refresh.
  setAuto(true);
  if (getAccessPassword()) {
    loadWithCache();
  } else {
    showAuthModal(false);
  }
})();
