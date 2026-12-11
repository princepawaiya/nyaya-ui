CREATE TABLE IF NOT EXISTS applicant_access_resets (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 reason VARCHAR(500) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id),
 INDEX(application_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS applicant_recovery_factors (
 application_id CHAR(36) PRIMARY KEY,
 secret_hash VARCHAR(255) NOT NULL,
 FOREIGN KEY(application_id) REFERENCES applications(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS applicant_recovery_grants (
 account_id CHAR(36) PRIMARY KEY,
 FOREIGN KEY(account_id) REFERENCES admin_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
