CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  auth_issuer TEXT NOT NULL,
  auth_subject TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Europe/Berlin',
  created_at TEXT NOT NULL,
  UNIQUE (auth_issuer, auth_subject)
);
