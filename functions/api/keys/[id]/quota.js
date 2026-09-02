/**
 * /api/keys/:id/quota  — query z.ai usage for a single stored key.
 *   GET ?hours=24  → { id, name, baseUrl, usage: {...}, fetchedAt }
 *
 * Decrypts the token in memory, queries z.ai, and never returns the token.
 */
import { getDecryptedKey } from '../../../_lib/keys.js';
import { fetchAllFor, requirePassword, jsonResponse } from '../../../_lib/zai.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;

  const fail = requirePassword(env, request);
  if (fail) return fail;
  if (!env.DB) return jsonResponse({ error: 'D1 binding `DB` is not configured.' }, 500);

  const hours = clampHours(new URL(request.url).searchParams.get('hours'));

  try {
    const key = await getDecryptedKey(env.DB, params.id, env);
    if (!key) return jsonResponse({ error: 'Key not found.' }, 404);

    const usage = await fetchAllFor(key.baseUrl, key.token, hours);
    return jsonResponse({
      id: key.id,
      name: key.name,
      baseUrl: key.baseUrl,
      usage,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse({ error: err.message, status: err.status || 500 }, 500);
  }
}

function clampHours(v) {
  const n = parseInt(v || '24', 10) || 24;
  return Math.min(Math.max(n, 1), 24 * 30);
}
