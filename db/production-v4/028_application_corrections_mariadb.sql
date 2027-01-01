-- Additive staging-only targeted correction requests and immutable replacement evidence.
CREATE TABLE IF NOT EXISTS application_correction_requests (
 id CHAR(36) PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 scope_json JSON NOT NULL,
 public_message VARCHAR(2000) NOT NULL,
 state ENUM('open','resubmitted','accepted','returned','cancelled') NOT NULL DEFAULT 'open',
 revision_id CHAR(36) NULL UNIQUE,
 created_by CHAR(36) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(created_by) REFERENCES admin_accounts(id),
 INDEX(application_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS application_correction_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_id CHAR(36) NOT NULL,
 actor_id CHAR(36) NULL,
 actor_name VARCHAR(255) NULL,
 event ENUM('open','resubmitted','accepted','returned','cancelled','evidence_viewed') NOT NULL,
 public_message VARCHAR(2000) NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(request_id) REFERENCES application_correction_requests(id),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 INDEX(request_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS application_correction_replacements (
 id CHAR(36) PRIMARY KEY,
 request_id CHAR(36) NOT NULL,
 category VARCHAR(40) NOT NULL,
 original_document_id CHAR(36) NOT NULL,
 storage_key VARCHAR(255) NOT NULL,
 media_type VARCHAR(100) NOT NULL,
 byte_count INT UNSIGNED NOT NULL,
 sha256 CHAR(64) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(request_id) REFERENCES application_correction_requests(id),
 UNIQUE(request_id,category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
