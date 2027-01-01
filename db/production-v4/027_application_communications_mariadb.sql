-- Batch 5: isolated synthetic mail queue and append-only communication events.
CREATE TABLE IF NOT EXISTS application_communications (
 id CHAR(36) PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 source_key VARCHAR(100) NOT NULL UNIQUE,
 kind ENUM('access_reset','certificate_issued','certificate_reissued') NOT NULL,
 recipient_mask VARCHAR(255) NULL,
 recipient_hash CHAR(64) NULL,
 subject VARCHAR(255) NOT NULL,
 encrypted_payload MEDIUMBLOB NULL,
 attachment_certificate_number CHAR(36) NULL,
 attachment_sha256 CHAR(64) NULL,
 state ENUM('queued','simulated','suppressed') NOT NULL,
 created_by CHAR(36) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(created_by) REFERENCES admin_accounts(id),
 INDEX(application_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS application_communication_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 communication_id CHAR(36) NOT NULL,
 actor_id CHAR(36) NULL,
 actor_name VARCHAR(255) NULL,
 event ENUM('queued','simulated','suppressed','redeemed','superseded') NOT NULL,
 reason_code VARCHAR(64) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(communication_id) REFERENCES application_communications(id),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 INDEX(communication_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS application_communication_grants (
 token_hash CHAR(64) PRIMARY KEY,
 communication_id CHAR(36) NOT NULL UNIQUE,
 application_id CHAR(36) NOT NULL,
 access_hash CHAR(64) NOT NULL,
 encrypted_code BLOB NULL,
 expires_at DATETIME(3) NOT NULL,
 consumed_at DATETIME(3) NULL,
 revoked_at DATETIME(3) NULL,
 FOREIGN KEY(communication_id) REFERENCES application_communications(id),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 INDEX(application_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS application_communication_limits (
 scope_hash CHAR(64) PRIMARY KEY,
 window_id BIGINT UNSIGNED NOT NULL,
 attempts INT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
