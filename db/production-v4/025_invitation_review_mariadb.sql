-- V4.0 batch 3 only: independent invitation review evidence. No live application changes.
CREATE TABLE IF NOT EXISTS invitation_recommendation_assignments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 draft_id CHAR(36) NOT NULL,
 member_id CHAR(36) NOT NULL,
 registrar_id CHAR(36) NOT NULL,
 registrar_name VARCHAR(255) NOT NULL,
 encrypted_authority BLOB NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(draft_id) REFERENCES invitation_drafts(id),
 FOREIGN KEY(member_id) REFERENCES admin_accounts(id),
 FOREIGN KEY(registrar_id) REFERENCES admin_accounts(id),
 INDEX(draft_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS invitation_review_events (
 seq BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 id CHAR(36) NOT NULL UNIQUE,
 draft_id CHAR(36) NOT NULL,
 stage ENUM('scrutiny','recommendation','registrar') NOT NULL,
 outcome ENUM('cleared','clarification_required','not_cleared','recommended','not_recommended','approved','refused') NOT NULL,
 snapshot CHAR(64) NOT NULL,
 recommendation_assignment_id BIGINT UNSIGNED NULL,
 prior_event_id CHAR(36) NULL,
 actor_id CHAR(36) NOT NULL,
 actor_name VARCHAR(255) NOT NULL,
 actor_role VARCHAR(32) NOT NULL,
 encrypted_reasons BLOB NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(draft_id) REFERENCES invitation_drafts(id),
 FOREIGN KEY(actor_id) REFERENCES admin_accounts(id),
 FOREIGN KEY(recommendation_assignment_id) REFERENCES invitation_recommendation_assignments(id),
 FOREIGN KEY(prior_event_id) REFERENCES invitation_review_events(id),
 INDEX(draft_id,stage,seq)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
