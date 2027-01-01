-- V4 Batch 8: append-only controlled reopening and renewed attestation.
-- Apply only to the isolated synthetic CI schema for now.
CREATE TABLE IF NOT EXISTS invitation_reopenings (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 reopening_id CHAR(36) NOT NULL UNIQUE,
 draft_id CHAR(36) NOT NULL,
 application_id CHAR(36) NOT NULL,
 prior_approval_id CHAR(36) NOT NULL,
 prior_application_snapshot CHAR(64) NOT NULL,
 correction_anchor BIGINT UNSIGNED NOT NULL,
 registrar_id CHAR(36) NOT NULL,
 registrar_name VARCHAR(255) NOT NULL,
 encrypted_reason BLOB NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX(application_id,id),
 FOREIGN KEY(draft_id) REFERENCES invitation_handovers(draft_id),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(prior_approval_id) REFERENCES invitation_review_events(id),
 FOREIGN KEY(registrar_id) REFERENCES admin_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS invitation_reattestations (
 reopening_id CHAR(36) PRIMARY KEY,
 approval_event_id CHAR(36) NOT NULL,
 snapshot CHAR(64) NOT NULL,
 application_snapshot CHAR(64) NOT NULL,
 exemption_event_id BIGINT UNSIGNED NULL,
 correction_event_id BIGINT UNSIGNED NOT NULL,
 registrar_id CHAR(36) NOT NULL,
 registrar_name VARCHAR(255) NOT NULL,
 encrypted_consent_reference BLOB NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(reopening_id) REFERENCES invitation_reopenings(reopening_id),
 FOREIGN KEY(approval_event_id) REFERENCES invitation_review_events(id),
 FOREIGN KEY(exemption_event_id) REFERENCES invitation_draft_events(id),
 FOREIGN KEY(correction_event_id) REFERENCES application_correction_events(id),
 FOREIGN KEY(registrar_id) REFERENCES admin_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
