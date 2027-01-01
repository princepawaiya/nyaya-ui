-- V4.0 staging only: additive invitation workspace. No existing row or schema is modified.
-- No trigger, automatic assessment exemption, application creation or certificate issuance.
CREATE TABLE IF NOT EXISTS invitation_drafts (
 id CHAR(36) PRIMARY KEY,
 payload MEDIUMBLOB NOT NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 1,
 created_by CHAR(36) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX(updated_at,id),
 FOREIGN KEY(created_by) REFERENCES admin_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS invitation_draft_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 draft_id CHAR(36) NOT NULL,
 actor_id CHAR(36) NOT NULL,
 actor_name VARCHAR(255) NOT NULL,
 actor_role VARCHAR(32) NOT NULL,
 event_type ENUM('draft_created','draft_updated','assessment_exemption_evidence') NOT NULL,
 encrypted_detail MEDIUMBLOB NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(draft_id) REFERENCES invitation_drafts(id),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 INDEX(draft_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
