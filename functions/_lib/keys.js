/**
 * D1-backed CRUD for stored z.ai keys.
 *
 * Tokens are AES-GCM encrypted before storage (see _lib/crypto.js); the
 * plaintext only ever lives in Worker memory. Public list/get helpers strip
 * the ciphertext so it is never sent to the client.
 */

import { encryptToken, decryptToken } from './crypto.js';

const DEFAULT_BASE_URL = 'https://api.z.ai';

/** Generate a v4 UUID via Web Crypto (available in Workers). */
function uuid() {
  return crypto.randomUUID();
}

/** Shape a DB row into the SAFE public representation (no ciphertext). */
function toPublic(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.base_url || DEFAULT_BASE_URL,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** List all keys (public shape only). Ordered oldest-first. */
export async function listKeys(db) {
  const { results } = await db.prepare('SELECT * FROM keys ORDER BY created_at ASC').all();
  return (results || []).map(toPublic);
}

/** Get one key's public shape, or null. */
export async function getKey(db, id) {
  const row = await db.prepare('SELECT * FROM keys WHERE id = ?').bind(id).first();
  return toPublic(row);
}

/**
 * Get one key WITH its decrypted plaintext token (server-side use only).
 * Returns { ...public, token } or null.
 */
export async function getDecryptedKey(db, id, env) {
  const row = await db.prepare('SELECT * FROM keys WHERE id = ?').bind(id).first();
  if (!row) return null;
  const token = await decryptToken(row.cipher, env);
  return { ...toPublic(row), token };
}

/** Insert a new key. Returns the public shape. */
export async function addKey(db, env, { name, token, baseUrl }) {
  if (!name || !name.trim()) throw new Error('name is required');
  if (!token || !token.trim()) throw new Error('token is required');

  const id = uuid();
  const now = Date.now();
  const cipher = await encryptToken(token.trim(), env);
  const base = (baseUrl && baseUrl.trim()) || null;

  await db
    .prepare('INSERT INTO keys (id, name, cipher, base_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, name.trim(), cipher, base, now, now)
    .run();

  return { id, name: name.trim(), baseUrl: base || DEFAULT_BASE_URL, createdAt: now, updatedAt: now };
}

/**
 * Partial update. Any of { name, token, baseUrl }. When `token` is supplied,
 * re-encrypt and rotate the ciphertext. Returns the updated public shape.
 */
export async function updateKey(db, env, id, { name, token, baseUrl }) {
  const existing = await db.prepare('SELECT * FROM keys WHERE id = ?').bind(id).first();
  if (!existing) return null;

  const now = Date.now();
  const fields = [];
  const values = [];

  if (name !== undefined) {
    if (!String(name).trim()) throw new Error('name cannot be empty');
    fields.push('name = ?');
    values.push(String(name).trim());
  }
  if (baseUrl !== undefined) {
    fields.push('base_url = ?');
    values.push(String(baseUrl).trim() || null);
  }
  if (token !== undefined) {
    if (!String(token).trim()) throw new Error('token cannot be empty');
    const cipher = await encryptToken(String(token).trim(), env);
    fields.push('cipher = ?');
    values.push(cipher);
  }

  if (!fields.length) {
    // Nothing to update.
    return toPublic(existing);
  }

  fields.push('updated_at = ?');
  values.push(now);
  values.push(id);

  await db.prepare(`UPDATE keys SET ${fields.join(', ')} WHERE id = ?`).bind(...values).run();
  return getKey(db, id);
}

/** Delete a key by id. Returns true if a row was removed. */
export async function deleteKey(db, id) {
  const result = await db.prepare('DELETE FROM keys WHERE id = ?').bind(id).run();
  return (result && result.meta && result.meta.changes > 0) || false;
}
