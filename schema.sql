-- z.ai Coding Plan dashboard — D1 schema
-- Apply locally:    npx wrangler d1 execute zai-dashboard --local --file=schema.sql
-- Apply remote:     npx wrangler d1 execute zai-dashboard --remote --file=schema.sql

DROP TABLE IF EXISTS keys;

CREATE TABLE keys (
  id          TEXT PRIMARY KEY,        -- uuid
  name        TEXT NOT NULL,           -- user-facing label, e.g. "主号"
  cipher      TEXT NOT NULL,           -- base64(iv || ciphertext) of the token
  base_url    TEXT,                    -- optional override, defaults to https://api.z.ai
  created_at  INTEGER NOT NULL,        -- epoch ms
  updated_at  INTEGER NOT NULL         -- epoch ms
);

CREATE INDEX IF NOT EXISTS idx_keys_created_at ON keys(created_at);
