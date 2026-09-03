/**
 * z.ai Coding Plan monitor API client.
 *
 * Web-standard (fetch) port of the reference Node script that queries
 * the z.ai (or ZhipuAI) monitor endpoints. Works in Cloudflare Workers /
 * Pages Functions as well as Node 18+.
 *
 * Endpoints (derived from the base domain of ANTHROPIC_BASE_URL):
 *   GET {base}/api/monitor/usage/quota/limit   — overall quota windows
 *   GET {base}/api/monitor/usage/model-usage   — per-model usage (needs time range)
 *   GET {base}/api/monitor/usage/tool-usage    — per-tool / MCP usage (needs time range)
 *
 * Auth: the token is sent verbatim in the `Authorization` header
 * (NOT a Bearer token). This mirrors ANTHROPIC_AUTH_TOKEN usage.
 *
 * NOTE: The core fetch functions take an EXPLICIT (baseUrl, token) pair so
 * they can be used per-key (D1 mode) as well as with the legacy env token.
 */

const DEFAULT_BASE_URL = 'https://api.z.ai';

const ENDPOINTS = {
  quotaLimit: '/api/monitor/usage/quota/limit',
  modelUsage: '/api/monitor/usage/model-usage',
  toolUsage: '/api/monitor/usage/tool-usage',
};

/** Resolve the effective base domain from env (legacy / fallback path). */
export function resolveBaseUrl(env = {}) {
  return (env.ZAI_BASE_URL && String(env.ZAI_BASE_URL).trim()) || DEFAULT_BASE_URL;
}

/** Format a Date as `yyyy-MM-dd HH:mm:ss` (matches the reference script). */
export function formatDateTime(date) {
  const p = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ` +
    `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`
  );
}

/**
 * Build a time range ending "now" spanning `hours` back.
 * Returns both the formatted strings AND epoch-ms numbers, so callers can
 * try multiple request formats (z.ai changed its accepted format in the past,
 * causing 405s on the string format).
 */
export function rangeLastHours(hours = 24, now = new Date()) {
  const end = new Date(now);
  const start = new Date(now.getTime() - hours * 3600 * 1000);
  return {
    startTime: formatDateTime(start),
    endTime: formatDateTime(end),
    startMs: start.getTime(),
    endMs: end.getTime(),
  };
}

/** Month-to-date range (1st of current month 00:00:00 → now). MCP quota
 *  resets monthly, so tool-usage queries use this window to match it. */
export function monthToDateRange(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  return {
    startTime: formatDateTime(start),
    endTime: formatDateTime(now),
    startMs: start.getTime(),
    endMs: now.getTime(),
  };
}

/**
 * Browser-like headers. z.ai fronts these endpoints with an Aliyun CDN/WAF
 * that returns 405 for parameterized requests lacking browser fingerprints
 * (e.g. Cloudflare Workers' default no-UA fetch). Sending a real browser
 * UA + Accept + Referer/Origin makes the requests pass.
 */
const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'en-US,en;q=0.9',
  Referer: 'https://z.ai/',
  Origin: 'https://z.ai',
};

/**
 * Core request helper. Returns parsed JSON (`json.data || json`) on success.
 * Throws an Error including status + body excerpt on non-200.
 *
 * @param {string} baseUrl
 * @param {string} token   raw token, sent verbatim in Authorization header
 * @param {object} opts    { path, query, label }
 */
async function callMonitor(baseUrl, token, { path, query, label }) {
  const url = new URL(baseUrl);
  url.pathname = path;
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    }
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      ...BROWSER_HEADERS,
      Authorization: token,
      'Content-Type': 'application/json',
    },
  });

  const text = await res.text();
  if (!res.ok) {
    const excerpt = text.length > 400 ? text.slice(0, 400) + '…' : text;
    const err = new Error(`[${label}] HTTP ${res.status}: ${excerpt}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }

  try {
    const json = JSON.parse(text);
    return json.data !== undefined ? json.data : json;
  } catch {
    // Not JSON — return raw text wrapped so callers can still display it.
    return { _raw: text };
  }
}

/**
 * Raw GET that returns the UN-normalized parsed JSON (for diagnostics).
 * Same request behavior as callMonitor, but no `data` unwrapping normalization.
 */
export async function callMonitorRaw(baseUrl, token, path, query) {
  const url = new URL(baseUrl);
  url.pathname = path;
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    }
  }
  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: { Authorization: token, 'Accept-Language': 'en-US,en', 'Content-Type': 'application/json' },
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch {
    return { _raw: text };
  }
}

/** POST variant of callMonitor: JSON body instead of query params. */
async function callMonitorPost(baseUrl, token, { path, body, label }) {
  const url = new URL(baseUrl);
  url.pathname = path;
  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: {
      ...BROWSER_HEADERS,
      Authorization: token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body || {}),
  });
  return parseMonitorResponse(res, label);
}

/** Shared response handling for callMonitor / callMonitorPost. */
async function parseMonitorResponse(res, label) {
  const text = await res.text();
  if (!res.ok) {
    const excerpt = text.length > 400 ? text.slice(0, 400) + '…' : text;
    const err = new Error(`[${label}] HTTP ${res.status}: ${excerpt}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  try {
    const json = JSON.parse(text);
    return json.data !== undefined ? json.data : json;
  } catch {
    return { _raw: text };
  }
}

/**
 * Fetch a time-ranged usage endpoint (model-usage / tool-usage), trying
 * multiple request formats. The GET + "yyyy-MM-dd HH:mm:ss" string format
 * is what z.ai's web console and the zai-usage-tracker extension still use
 * today — the 405s we saw came from the Aliyun WAF rejecting Workers'
 * no-UA fetches, NOT the format. Browser headers now go on every attempt;
 * the other formats stay as belt-and-suspenders:
 *   1. GET + query startTime/endTime as "yyyy-MM-dd HH:mm:ss" ← current format
 *   2. GET + query startTime/endTime in epoch ms
 *   3. POST + JSON body {startTime, endTime} in epoch ms
 */
async function fetchUsageEndpoint(baseUrl, token, path, label, range) {
  const attempts = [
    () =>
      callMonitor(baseUrl, token, {
        path,
        query: { startTime: range.startTime, endTime: range.endTime },
        label,
      }),
    () =>
      callMonitor(baseUrl, token, {
        path,
        query: { startTime: range.startMs, endTime: range.endMs },
        label,
      }),
    () =>
      callMonitorPost(baseUrl, token, {
        path,
        body: { startTime: range.startMs, endTime: range.endMs },
        label,
      }),
  ];

  let lastErr;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (err) {
      lastErr = err;
      // 401/403 = auth problems — no point trying other formats.
      if (err.status === 401 || err.status === 403) throw err;
    }
  }
  throw lastErr;
}

/**
 * Normalize a quota limits array so the frontend gets stable, friendly shapes
 * regardless of the raw `type` strings.
 *
 * Reference semantics (from the script):
 *   TOKENS_LIMIT → "Token usage(5 Hour)"   : { percentage }
 *   TIME_LIMIT   → "MCP usage(1 Month)"    : { percentage, currentValue, usage, usageDetails }
 */
export function normalizeQuotaLimits(limits = []) {
  return (limits || []).map((item) => {
    const type = item.type || item.limitType || '';
    switch (type) {
      case 'TOKENS_LIMIT':
        return {
          type: 'TOKENS_LIMIT',
          label: 'Token usage (5 Hour)',
          percentage: item.percentage,
          resetAt: pickReset(item),
          raw: item,
        };
      case 'TIME_LIMIT':
        return {
          type: 'TIME_LIMIT',
          label: 'MCP usage (1 Month)',
          percentage: item.percentage,
          currentValue: item.currentValue,
          total: item.usage,
          usageDetails: item.usageDetails,
          resetAt: pickReset(item),
          raw: item,
        };
      default:
        // Unknown limit type — keep the raw item so nothing is lost.
        return { type: type || 'UNKNOWN', label: type || 'Unknown limit', ...item };
    }
  });
}

/** Try several candidate field names for a reset timestamp.
 *  z.ai actually uses `nextResetTime` (epoch ms). */
function pickReset(item) {
  const candidates = [
    'nextResetTime', // ← z.ai's actual field name (epoch ms)
    'resetAt',
    'resetTime',
    'reset_at',
    'resetTimestamp',
    'expiresAt',
    'windowEnd',
  ];
  for (const key of candidates) {
    if (item[key] != null) return item[key];
  }
  // Some payloads nest under `window` / `limit`.
  const nested = item.window || item.limit || item.period || {};
  for (const key of candidates) {
    if (nested[key] != null) return nested[key];
  }
  return null;
}

// ============================================================
// Core (explicit token) API — used by both D1 mode and env mode.
// ============================================================

/** GET /api/monitor/usage/quota/limit with an explicit token. */
export function fetchQuotaLimitFor(baseUrl, token) {
  return callMonitor(baseUrl, token, { path: ENDPOINTS.quotaLimit, label: 'Quota limit' }).then(
    (data) => ({
      limits: normalizeQuotaLimits(
        data && data.limits ? data.limits : Array.isArray(data) ? data : []
      ),
      raw: data,
    })
  );
}

/**
 * Usage endpoints (model/tool) with format fallback — see fetchUsageEndpoint.
 * `range` = { startTime, endTime, startMs, endMs } from rangeLastHours().
 */
export function fetchModelUsageFor(baseUrl, token, range) {
  return fetchUsageEndpoint(baseUrl, token, ENDPOINTS.modelUsage, 'Model usage', range);
}

export function fetchToolUsageFor(baseUrl, token, range) {
  return fetchUsageEndpoint(baseUrl, token, ENDPOINTS.toolUsage, 'Tool usage', range);
}

/**
 * Aggregate a single (baseUrl, token): quota + model/tool usage for the last
 * `hours` concurrently. Each part is isolated.
 */
export async function fetchAllFor(baseUrl, token, hours = 24) {
  const range = rangeLastHours(hours);
  const monthRange = monthToDateRange(); // tool/MCP quota resets monthly

  const safe = (fn) =>
    fn().then(
      (data) => ({ ok: true, data }),
      (err) => ({ ok: false, error: err.message, status: err.status || null })
    );

  const [quota, modelUsage, toolUsage] = await Promise.all([
    safe(() => fetchQuotaLimitFor(baseUrl, token)),
    safe(() => fetchModelUsageFor(baseUrl, token, range)),
    safe(() => fetchToolUsageFor(baseUrl, token, monthRange)),
  ]);

  return {
    range: { startTime: range.startTime, endTime: range.endTime, hours },
    quota: quota.ok ? quota.data : { error: quota.error, status: quota.status },
    modelUsage: modelUsage.ok ? modelUsage.data : { error: modelUsage.error, status: modelUsage.status },
    toolUsage: toolUsage.ok ? toolUsage.data : { error: toolUsage.error, status: toolUsage.status },
  };
}

// ============================================================
// Legacy env-mode wrappers (back-compat for /api/quota, /api/usage).
// These read ZAI_AUTH_TOKEN / ZAI_BASE_URL from env.
// ============================================================

export function fetchQuotaLimit(env) {
  return fetchQuotaLimitFor(resolveBaseUrl(env), env.ZAI_AUTH_TOKEN);
}
export function fetchModelUsage(env, range) {
  return fetchModelUsageFor(resolveBaseUrl(env), env.ZAI_AUTH_TOKEN, range);
}
export function fetchToolUsage(env, range) {
  return fetchToolUsageFor(resolveBaseUrl(env), env.ZAI_AUTH_TOKEN, range);
}
export async function fetchAll(env, hours = 24) {
  const result = await fetchAllFor(resolveBaseUrl(env), env.ZAI_AUTH_TOKEN, hours);
  result.fetchedAt = new Date().toISOString();
  return result;
}

// ============================================================
// Shared HTTP helpers for endpoints.
// ============================================================

/** Validate that a token is configured; returns an error Response or null. */
export function requireToken(env) {
  if (!env.ZAI_AUTH_TOKEN) {
    return jsonResponse(
      {
        error: 'ZAI_AUTH_TOKEN is not configured.',
        hint: 'Set it in .dev.vars (local) or via `wrangler pages secret put ZAI_AUTH_TOKEN` (prod).',
      },
      500
    );
  }
  return null;
}

/**
 * Access-password gate (optional). Returns an error Response (401) when the
 * password is set but missing/wrong, otherwise null.
 *
 * For D1 (key-management) endpoints use requirePassword() instead — that one
 * REQUIRES a password to be set at all.
 */
export function checkAccessPassword(env, request) {
  const expected = env.ACCESS_PASSWORD;
  if (!expected) return null; // gate disabled
  const provided = request.headers.get('x-access-password');
  if (provided !== expected) {
    return jsonResponse({ error: 'Unauthorized', passwordRequired: true }, 401);
  }
  return null;
}

/**
 * STRICT password gate for D1 / key-management endpoints.
 * Returns an error Response when:
 *   - no ACCESS_PASSWORD is configured at all (403, must configure), or
 *   - the provided password is wrong/missing (401).
 * Returns null when OK.
 */
export function requirePassword(env, request) {
  if (!env.ACCESS_PASSWORD) {
    return jsonResponse(
      {
        error: 'ACCESS_PASSWORD is not configured.',
        hint: 'Key management requires a password. Set ACCESS_PASSWORD in .dev.vars (local) or via `wrangler pages secret put ACCESS_PASSWORD` (prod).',
      },
      403
    );
  }
  return checkAccessPassword(env, request); // 401 if wrong/missing
}

/** JSON helper that works on Workers Response. */
export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}
