-- Isolated V4.0 batch 4: one-to-one link to an applicant-submitted application.
-- No application, certificate, assessment, credential or document row is recreated.
CREATE TABLE IF NOT EXISTS invitation_handovers (
 draft_id CHAR(36) PRIMARY KEY,
 application_id CHAR(36) NOT NULL UNIQUE,
 approval_event_id CHAR(36) NOT NULL,
 snapshot CHAR(64) NOT NULL,
 application_snapshot CHAR(64) NOT NULL,
 exemption_event_id BIGINT UNSIGNED NULL,
 registrar_id CHAR(36) NOT NULL,
 registrar_name VARCHAR(255) NOT NULL,
 encrypted_consent_reference BLOB NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(draft_id) REFERENCES invitation_drafts(id),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(approval_event_id) REFERENCES invitation_review_events(id),
 FOREIGN KEY(exemption_event_id) REFERENCES invitation_draft_events(id),
 FOREIGN KEY(registrar_id) REFERENCES admin_accounts(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
