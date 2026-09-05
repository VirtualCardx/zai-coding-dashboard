/**
 * /api/keys  — collection endpoint.
 *   GET  → list all keys (public shape; NO ciphertext, NO plaintext)
 *   POST → create a key { name, token, baseUrl? }
 *
 * Both methods require a valid ACCESS_PASSWORD (strict gate).
 */
import { listKeys, addKey } from '../_lib/keys.js';
import { requirePassword, jsonResponse } from '../_lib/zai.js';

export async function onRequestGet(context) {
  const { env, request } = context;

  const fail = requirePassword(env, request);
  if (fail) return fail;
  if (!env.DB) return jsonResponse({ error: 'D1 binding `DB` is not configured.' }, 500);

  try {
    const keys = await listKeys(env.DB);
    return jsonResponse({ keys });
  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  }
}

export async function onRequestPost(context) {
  const { env, request } = context;

  const fail = requirePassword(env, request);
  if (fail) return fail;
  if (!env.DB) return jsonResponse({ error: 'D1 binding `DB` is not configured.' }, 500);

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400);
  }

  try {
    const created = await addKey(env.DB, env, {
      name: body.name,
      token: body.token,
      baseUrl: body.baseUrl,
    });
    return jsonResponse({ key: created }, 201);
  } catch (err) {
    const status = /required|cannot be empty/.test(err.message) ? 400 : 500;
    return jsonResponse({ error: err.message }, status);
  }
}
