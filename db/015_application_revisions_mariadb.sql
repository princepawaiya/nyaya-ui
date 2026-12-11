CREATE TABLE IF NOT EXISTS application_revisions (
 id CHAR(36) PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 previous_data JSON NOT NULL,
 previous_acceptance JSON NOT NULL,
 previous_documents JSON NOT NULL,
 revised_data JSON NOT NULL,
 revised_acceptance JSON NOT NULL,
 revised_documents JSON NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 INDEX(application_id,recorded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
