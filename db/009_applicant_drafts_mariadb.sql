-- Additive migration; does not alter existing applications or administrative accounts.
CREATE TABLE IF NOT EXISTS applicant_drafts (
 id CHAR(36) PRIMARY KEY,
 access_hash CHAR(64) NOT NULL UNIQUE,
 encrypted_payload MEDIUMTEXT NOT NULL,
 application_reference VARCHAR(64) NULL UNIQUE,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);
