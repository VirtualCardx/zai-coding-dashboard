/**
 * /api/dashboard  — main data source for the multi-key UI.
 *   GET ?hours=24
 *
 * Lists all keys, then queries z.ai for EACH key concurrently. Returns:
 *   {
 *     keys: [ { id, name, baseUrl, createdAt, usage: { quota, modelUsage, ... }, error? } ],
 *     range, fetchedAt
 *   }
 *
 * Requires ACCESS_PASSWORD (strict). Each key is independent — one key's
 * failure (bad token, network) doesn't affect others.
 */
import { listKeys, getDecryptedKey } from '../_lib/keys.js';
import { fetchAllFor, requirePassword, jsonResponse } from '../_lib/zai.js';

export async function onRequestGet(context) {
  const { env, request } = context;

  const fail = requirePassword(env, request);
  if (fail) return fail;
  if (!env.DB) return jsonResponse({ error: 'D1 binding `DB` is not configured.' }, 500);

  const hours = clampHours(new URL(request.url).searchParams.get('hours'));

  try {
    const keys = await listKeys(env.DB);

    // Query each key concurrently. Decrypt in memory, never leak the token.
    const results = await Promise.all(
      keys.map(async (k) => {
        try {
          const full = await getDecryptedKey(env.DB, k.id, env);
          if (!full) return { ...k, error: 'Key not found', usage: null };
          const usage = await fetchAllFor(full.baseUrl, full.token, hours);
          return { id: k.id, name: k.name, baseUrl: k.baseUrl, createdAt: k.createdAt, usage };
        } catch (err) {
          return { id: k.id, name: k.name, baseUrl: k.baseUrl, createdAt: k.createdAt, error: err.message, usage: null };
        }
      })
    );

    return jsonResponse({ keys: results, hours, fetchedAt: new Date().toISOString() });
  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  }
}

function clampHours(v) {
  const n = parseInt(v || '24', 10) || 24;
  return Math.min(Math.max(n, 1), 24 * 30);
}
