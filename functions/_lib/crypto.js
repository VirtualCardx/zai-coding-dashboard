/**
 * AES-GCM (256) helpers for encrypting z.ai tokens at rest in D1.
 *
 * Pure Web Crypto — works in Cloudflare Workers and Node 18+ with zero deps.
 *
 * Format of the stored string:  base64( iv(12B) || ciphertext+tag )
 *
 * The encryption key is read from env.ENCRYPTION_KEY (base64, 32 bytes).
 * Plaintext tokens NEVER touch the database or logs.
 */

const IV_LEN = 12; // 96-bit IV is the GCM recommendation

/** Validate/derive a CryptoKey from the env base64 string (cached on the env obj). */
async function getKey(env) {
  const raw = env.ENCRYPTION_KEY;
  if (!raw) {
    const err = new Error('ENCRYPTION_KEY is not configured.');
    err.status = 500;
    throw err;
  }
  // Cache on env to avoid re-importing per request.
  if (!env.__cryptoKeyCache) {
    let bytes;
    try {
      bytes = base64ToBytes(raw);
    } catch {
      const err = new Error('ENCRYPTION_KEY is not valid base64.');
      err.status = 500;
      throw err;
    }
    if (bytes.byteLength !== 32) {
      const err = new Error(`ENCRYPTION_KEY must be 32 bytes (got ${bytes.byteLength}).`);
      err.status = 500;
      throw err;
    }
    env.__cryptoKeyCache = await crypto.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, [
      'encrypt',
      'decrypt',
    ]);
  }
  return env.__cryptoKeyCache;
}

/** Encrypt a plaintext token → returns base64(iv || ciphertext+tag). */
export async function encryptToken(plain, env) {
  if (!plain) throw new Error('Cannot encrypt empty token.');
  const key = await getKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plain)
  );
  // Concatenate iv + ciphertext into one buffer, then base64.
  const combined = new Uint8Array(iv.byteLength + ct.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ct), iv.byteLength);
  return bytesToBase64(combined);
}

/** Decrypt base64(iv || ciphertext+tag) → plaintext token. */
export async function decryptToken(cipher, env) {
  if (!cipher) throw new Error('Cannot decrypt empty ciphertext.');
  const key = await getKey(env);
  const combined = base64ToBytes(cipher);
  if (combined.byteLength <= IV_LEN) {
    throw new Error('Ciphertext too short.');
  }
  const iv = combined.slice(0, IV_LEN);
  const data = combined.slice(IV_LEN);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  return new TextDecoder().decode(plain);
}

// ---- base64 <-> Uint8Array (works without Buffer in Workers) ----
function bytesToBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function base64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
