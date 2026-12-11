-- Apply to the existing MariaDB database before activating submissions or tracking.
CREATE TABLE IF NOT EXISTS applicant_tracking (
 application_id CHAR(36) PRIMARY KEY,
 access_hash CHAR(64) NOT NULL,
 FOREIGN KEY(application_id) REFERENCES applications(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
