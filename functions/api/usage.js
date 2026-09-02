/**
 * GET /api/usage?type=model|tool&hours=24
 *
 * Per-model or per-tool usage for the last `hours` (default 24, max 720).
 */
import {
  fetchModelUsage,
  fetchToolUsage,
  rangeLastHours,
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
  const type = (url.searchParams.get('type') || 'model').toLowerCase();
  const hours = Math.min(Math.max(parseInt(url.searchParams.get('hours') || '24', 10) || 24, 1), 24 * 30);
  const range = rangeLastHours(hours);

  try {
    const data =
      type === 'tool'
        ? await fetchToolUsage(env, range)
        : await fetchModelUsage(env, range);
    return jsonResponse({ type, range: { startTime: range.startTime, endTime: range.endTime, hours }, data, fetchedAt: new Date().toISOString() });
  } catch (err) {
    return jsonResponse({ error: err.message, status: err.status || 500 }, 500);
  }
}
