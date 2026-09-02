/**
 * GET /api/quota?hours=24
 *
 * Aggregated snapshot: quota limits + model/tool usage for the last `hours`.
 * Each section degrades independently if the upstream endpoint fails.
 */
import {
  fetchAll,
  fetchQuotaLimit,
  requireToken,
  checkAccessPassword,
  jsonResponse,
} from '../_lib/zai.js';

export async function onRequestGet(context) {
  const { env, request } = context;

  const authFail = checkAccessPassword(env, request);
  if (authFail) return authFail;

  const noToken = requireToken(env);
  if (noToken) return noToken;

  const url = new URL(request.url);
  const lite = url.searchParams.get('lite') === '1';
  const hours = Math.min(Math.max(parseInt(url.searchParams.get('hours') || '24', 10) || 24, 1), 24 * 30);

  try {
    if (lite) {
      // Lightweight: only the quota limits (for fast auto-refresh).
      const data = await fetchQuotaLimit(env);
      return jsonResponse({ quota: data, fetchedAt: new Date().toISOString() });
    }
    return jsonResponse(await fetchAll(env, hours));
  } catch (err) {
    return jsonResponse({ error: err.message, status: err.status || 500 }, 500);
  }
}
