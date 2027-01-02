-- V4.1 additive development schema. Not part of V4.0 production migration order.
-- Apply only to disposable fixtures until acceptance and explicit release approval.
CREATE TABLE IF NOT EXISTS v41_mail_senders (
 id CHAR(36) PRIMARY KEY,
 address VARCHAR(254) NOT NULL UNIQUE,
 credential_slot VARCHAR(64) NOT NULL UNIQUE,
 enabled TINYINT(1) NOT NULL DEFAULT 0,
 verified_at DATETIME(3) NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_mail_settings (
 id TINYINT UNSIGNED PRIMARY KEY,
 default_sender_id CHAR(36) NOT NULL,
 authorization_address VARCHAR(254) NOT NULL,
 authorization_verified_at DATETIME(3) NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 FOREIGN KEY(default_sender_id) REFERENCES v41_mail_senders(id),
 CHECK (id=1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_mail_user_grants (
 account_id CHAR(36) NOT NULL,
 sender_id CHAR(36) NOT NULL,
 individual_allowed TINYINT(1) NOT NULL DEFAULT 0,
 bulk_allowed TINYINT(1) NOT NULL DEFAULT 0,
 attachments_allowed TINYINT(1) NOT NULL DEFAULT 0,
 PRIMARY KEY(account_id,sender_id),
 FOREIGN KEY(account_id) REFERENCES admin_accounts(id),
 FOREIGN KEY(sender_id) REFERENCES v41_mail_senders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_mail_role_grants (
 role ENUM('super_admin','registrar','scrutiny_officer','assessment_officer','committee_member','audit_officer') NOT NULL,
 sender_id CHAR(36) NOT NULL,
 individual_allowed TINYINT(1) NOT NULL DEFAULT 0,
 bulk_allowed TINYINT(1) NOT NULL DEFAULT 0,
 attachments_allowed TINYINT(1) NOT NULL DEFAULT 0,
 PRIMARY KEY(role,sender_id),
 FOREIGN KEY(sender_id) REFERENCES v41_mail_senders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_mail_operations (
 id CHAR(36) PRIMARY KEY,
 actor_id CHAR(36) NOT NULL,
 sender_id CHAR(36) NOT NULL,
 reason VARCHAR(40) NOT NULL,
 fingerprint CHAR(64) NOT NULL,
 otp_digest CHAR(64) NULL,
 otp_expires_at DATETIME(3) NOT NULL,
 otp_attempts INT UNSIGNED NOT NULL DEFAULT 0,
 consumed_at DATETIME(3) NULL,
 encrypted_draft MEDIUMBLOB NOT NULL,
 state ENUM('awaiting_otp','authorized','cancelled','expired') NOT NULL DEFAULT 'awaiting_otp',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 FOREIGN KEY(sender_id) REFERENCES v41_mail_senders(id),
 INDEX(actor_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_mail_outbox (
 id CHAR(36) PRIMARY KEY,
 operation_id CHAR(36) NULL,
 application_id CHAR(36) NULL,
 actor_id CHAR(36) NULL,
 sender_id CHAR(36) NOT NULL,
 source_key VARCHAR(160) NOT NULL UNIQUE,
 sender_address VARCHAR(254) NOT NULL,
 recipient_hash CHAR(64) NOT NULL,
 recipient_mask VARCHAR(254) NOT NULL,
 reason VARCHAR(40) NOT NULL,
 encrypted_payload MEDIUMBLOB NULL,
 state ENUM('queued','claimed','accepted','failed','uncertain','suppressed') NOT NULL DEFAULT 'queued',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 claimed_at DATETIME(3) NULL,
 completed_at DATETIME(3) NULL,
 FOREIGN KEY(operation_id) REFERENCES v41_mail_operations(id),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 FOREIGN KEY(sender_id) REFERENCES v41_mail_senders(id),
 INDEX(application_id,created_at),
 INDEX(state,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_mail_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 message_id CHAR(36) NULL,
 operation_id CHAR(36) NULL,
 actor_id CHAR(36) NULL,
 event VARCHAR(40) NOT NULL,
 reason_code VARCHAR(80) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(message_id) REFERENCES v41_mail_outbox(id),
 FOREIGN KEY(operation_id) REFERENCES v41_mail_operations(id),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 INDEX(message_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_applicant_email_index (
 application_id CHAR(36) PRIMARY KEY,
 email_hash CHAR(64) NOT NULL,
 INDEX(email_hash),
 FOREIGN KEY(application_id) REFERENCES applications(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_applicant_recovery_requests (
 id CHAR(36) PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 state ENUM('pending','authorized','completed','failed','cancelled') NOT NULL DEFAULT 'pending',
 privacy_sha256 CHAR(64) NOT NULL,
 requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 completed_at DATETIME(3) NULL,
 FOREIGN KEY(application_id) REFERENCES applications(id),
 INDEX(application_id,state,requested_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS v41_applicant_access_consents (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 purpose ENUM('status','recovery') NOT NULL,
 privacy_sha256 CHAR(64) NOT NULL,
 accepted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 INDEX(application_id,accepted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE TABLE IF NOT EXISTS v41_mail_operation_applications (
 operation_id CHAR(36) NOT NULL,
 application_id CHAR(36) NOT NULL,
 PRIMARY KEY(operation_id,application_id),
 FOREIGN KEY(operation_id) REFERENCES v41_mail_operations(id),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 INDEX(application_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
