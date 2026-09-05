/**
 * /api/keys/:id  — item endpoint.
 *   PATCH  → update { name?, token?, baseUrl? }
 *   DELETE → remove the key
 *
 * Both require a valid ACCESS_PASSWORD (strict gate).
 */
import { updateKey, deleteKey, getKey } from '../../_lib/keys.js';
import { requirePassword, jsonResponse } from '../../_lib/zai.js';

export async function onRequestPatch(context) {
  const { env, request, params } = context;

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
    const updated = await updateKey(env.DB, env, params.id, {
      name: body.name,
      token: body.token,
      baseUrl: body.baseUrl,
    });
    if (!updated) return jsonResponse({ error: 'Key not found.' }, 404);
    return jsonResponse({ key: updated });
  } catch (err) {
    const status = /cannot be empty/.test(err.message) ? 400 : 500;
    return jsonResponse({ error: err.message }, status);
  }
}

export async function onRequestDelete(context) {
  const { env, request, params } = context;

  const fail = requirePassword(env, request);
  if (fail) return fail;
  if (!env.DB) return jsonResponse({ error: 'D1 binding `DB` is not configured.' }, 500);

  try {
    const removed = await deleteKey(env.DB, params.id);
    if (!removed) return jsonResponse({ error: 'Key not found.' }, 404);
    return jsonResponse({ deleted: true, id: params.id });
  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  }
}

// GET on the item endpoint: return the public shape (no token).
export async function onRequestGet(context) {
  const { env, request, params } = context;
  const fail = requirePassword(env, request);
  if (fail) return fail;
  if (!env.DB) return jsonResponse({ error: 'D1 binding `DB` is not configured.' }, 500);
  const key = await getKey(env.DB, params.id);
  if (!key) return jsonResponse({ error: 'Key not found.' }, 404);
  return jsonResponse({ key });
}
