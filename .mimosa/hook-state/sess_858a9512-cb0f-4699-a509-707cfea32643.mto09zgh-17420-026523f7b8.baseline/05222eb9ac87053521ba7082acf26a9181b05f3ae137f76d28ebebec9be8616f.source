/**
 * GET /api/keys/direct
 *
 * Frontend-direct mode: returns every stored key WITH its decrypted token so
 * the browser can query z.ai's monitor API itself (real browser UA/TLS
 * fingerprint passes z.ai's WAF, which 405s Cloudflare-Worker fetches).
 *
 * SECURITY: plaintext tokens leave the server here BY DESIGN. The endpoint is
 * strictly gated by ACCESS_PASSWORD — same protection as key management.
 * Anyone with the dashboard password can already create/list/delete keys and
 * query usage through them, so token disclosure does not widen the trust
 * boundary meaningfully.
 */
import { listKeys, getDecryptedKey } from '../../_lib/keys.js';
import { requirePassword, jsonResponse } from '../../_lib/zai.js';

export async function onRequestGet(context) {
  const { env, request } = context;

  const fail = requirePassword(env, request);
  if (fail) return fail;
  if (!env.DB) return jsonResponse({ error: 'D1 binding `DB` is not configured.' }, 500);

  try {
    const keys = await listKeys(env.DB);
    const direct = await Promise.all(
      keys.map(async (k) => {
        try {
          const full = await getDecryptedKey(env.DB, k.id, env);
          return { id: k.id, name: k.name, baseUrl: k.baseUrl, token: full ? full.token : null };
        } catch {
          // Decryption failure (e.g. ENCRYPTION_KEY rotated) — surface without token.
          return { id: k.id, name: k.name, baseUrl: k.baseUrl, token: null, error: 'decrypt failed' };
        }
      })
    );
    return jsonResponse({ keys: direct });
  } catch (err) {
    return jsonResponse({ error: err.message }, 500);
  }
}
