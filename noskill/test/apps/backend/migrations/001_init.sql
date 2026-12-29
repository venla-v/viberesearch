CREATE TABLE users (
  id uuid PRIMARY KEY,
  email text UNIQUE,
  password_hash text,
  apple_sub text UNIQUE,
  google_sub text UNIQUE,
  sync_version bigint NOT NULL DEFAULT 0,
  consent_at timestamptz NOT NULL,
  password_changed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  prev_token_hash text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE password_resets (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_user ON password_resets(user_id);

-- Synced records. `data` is AES-256-GCM encrypted with the server's data key (NFR-18).
CREATE TABLE records (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  id text NOT NULL,
  version bigint NOT NULL,
  updated_at bigint NOT NULL,
  deleted boolean NOT NULL,
  device_id text NOT NULL,
  data bytea,
  PRIMARY KEY (user_id, type, id)
);
CREATE INDEX records_user_version ON records(user_id, version);

-- Versions that lost a sync conflict are archived here, never silently dropped (NFR-14).
CREATE TABLE sync_conflicts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  record_id text NOT NULL,
  device_id text NOT NULL,
  updated_at bigint NOT NULL,
  deleted boolean NOT NULL,
  data bytea,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sync_conflicts_user ON sync_conflicts(user_id);
