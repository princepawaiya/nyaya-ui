BEGIN;
CREATE TABLE admin_accounts (
 id uuid PRIMARY KEY,
 email text NOT NULL UNIQUE CHECK (email = lower(email)),
 display_name text NOT NULL,
 password_hash text NOT NULL,
 active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE admin_roles (
 account_id uuid NOT NULL REFERENCES admin_accounts(id),
 role text NOT NULL CHECK (role IN ('super_admin','registrar','scrutiny_officer','assessment_officer','committee_member','audit_officer')),
 PRIMARY KEY(account_id,role)
);
CREATE TABLE admin_mfa_credentials (
 account_id uuid PRIMARY KEY REFERENCES admin_accounts(id),
 encrypted_secret bytea NOT NULL,
 verified_at timestamptz,
 last_used_step bigint
);
CREATE TABLE admin_sessions (
 token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
 account_id uuid NOT NULL REFERENCES admin_accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 mfa_verified_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK (expires_at > created_at),
 CHECK (expires_at <= mfa_verified_at + interval '30 minutes')
);
CREATE INDEX admin_sessions_account ON admin_sessions(account_id);
CREATE TABLE admin_security_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account_id uuid REFERENCES admin_accounts(id),
 event_type text NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON admin_accounts,admin_roles,admin_mfa_credentials,admin_sessions,admin_security_events FROM PUBLIC;
COMMIT;
