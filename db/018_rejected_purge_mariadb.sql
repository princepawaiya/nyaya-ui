-- Apply only after 017. Purge remains disabled unless explicitly enabled.
CREATE TABLE IF NOT EXISTS rejected_purge_holds (
 application_id CHAR(36) PRIMARY KEY,
 FOREIGN KEY(application_id) REFERENCES applications(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS rejected_purge_jobs (
 application_id CHAR(36) PRIMARY KEY,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS rejected_purge_audit (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 officer_id CHAR(36) NOT NULL,
 event_type ENUM('database_deleted','storage_deleted') NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
