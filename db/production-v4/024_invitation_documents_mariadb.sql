-- V4.0 batch 2: isolated documents and append-only verification evidence.
CREATE TABLE IF NOT EXISTS invitation_documents (
 id CHAR(36) PRIMARY KEY,
 draft_id CHAR(36) NOT NULL,
 category VARCHAR(40) NOT NULL,
 version INT UNSIGNED NOT NULL,
 encrypted_bytes MEDIUMBLOB NOT NULL,
 sha256 CHAR(64) NOT NULL,
 media_type VARCHAR(32) NOT NULL,
 byte_count INT UNSIGNED NOT NULL,
 uploaded_by CHAR(36) NOT NULL,
 uploaded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE(draft_id,category,version),
 FOREIGN KEY(draft_id) REFERENCES invitation_drafts(id),
 FOREIGN KEY(uploaded_by) REFERENCES admin_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS invitation_document_assignments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 draft_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 registrar_id CHAR(36) NOT NULL,
 registrar_name VARCHAR(255) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(draft_id) REFERENCES invitation_drafts(id),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id),
 FOREIGN KEY(registrar_id) REFERENCES admin_accounts(id),
 INDEX(draft_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS invitation_document_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 document_id CHAR(36) NOT NULL,
 actor_id CHAR(36) NOT NULL,
 actor_name VARCHAR(255) NOT NULL,
 actor_role VARCHAR(32) NOT NULL,
 action ENUM('uploaded','downloaded','verification') NOT NULL,
 outcome ENUM('verified','clarification_required','not_verified') NULL,
 encrypted_notes BLOB NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(document_id) REFERENCES invitation_documents(id),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 INDEX(document_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
