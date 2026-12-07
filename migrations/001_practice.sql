CREATE SCHEMA practice;
CREATE TABLE practice.migrations(version int PRIMARY KEY, digest text NOT NULL);
CREATE TABLE practice.users (
 id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL,
 image text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE practice.sessions (
 id text PRIMARY KEY, token text NOT NULL UNIQUE, user_id text NOT NULL REFERENCES practice.users ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, ip_address text, user_agent text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE practice.accounts (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES practice.users ON DELETE CASCADE, account_id text NOT NULL, provider_id text NOT NULL,
 access_token text, refresh_token text, id_token text, access_token_expires_at timestamptz, refresh_token_expires_at timestamptz,
 scope text, password text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, UNIQUE(provider_id,account_id)
);
CREATE TABLE practice.verifications (
 id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz, updated_at timestamptz
);
CREATE TABLE practice.legacy_links (owner text PRIMARY KEY REFERENCES practice.users ON DELETE CASCADE, legacy_id uuid NOT NULL UNIQUE);
CREATE TABLE practice.interviews (
 id uuid PRIMARY KEY, owner text NOT NULL REFERENCES practice.users ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), due timestamptz, body jsonb NOT NULL,
 evidence_hash text, evaluator text, failures int NOT NULL DEFAULT 0,
 CHECK(body->>'id'=id::text), CHECK(body->>'state' IN ('ready','active','thinking','ended'))
);
CREATE INDEX interview_history ON practice.interviews(owner,created_at DESC);
CREATE INDEX interview_due ON practice.interviews(due) WHERE due IS NOT NULL;
CREATE TABLE practice.receipts (
 interview uuid REFERENCES practice.interviews ON DELETE CASCADE, key text NOT NULL, digest text NOT NULL,
 version int NOT NULL, PRIMARY KEY(interview,key)
);
CREATE TABLE practice.buckets (key text NOT NULL, period bigint NOT NULL, used int NOT NULL, expires timestamptz NOT NULL, PRIMARY KEY(key,period));
CREATE TABLE practice.calls (
 id uuid PRIMARY KEY, interview uuid REFERENCES practice.interviews ON DELETE SET NULL,
 token_hash text UNIQUE NOT NULL, call_id uuid UNIQUE, expires timestamptz NOT NULL,
 revoked boolean NOT NULL DEFAULT false, control text, cleanup_at timestamptz,
 last_position int NOT NULL DEFAULT 0, last_digest text, reply text
);
CREATE UNIQUE INDEX one_call ON practice.calls(interview) WHERE revoked=false;
