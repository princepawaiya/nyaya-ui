CREATE TABLE IF NOT EXISTS document_verifications (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 document_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 outcome ENUM('pending','verified','clarification_required','not_verified') NOT NULL,
 notes VARCHAR(2000) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(document_id) REFERENCES application_documents(id),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id),
 INDEX(document_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
