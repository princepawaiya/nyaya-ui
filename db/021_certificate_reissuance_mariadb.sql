-- Apply after 020. Preserve revoked PDFs and replacement history.
CREATE TABLE IF NOT EXISTS institutional_certificate_history (
 certificate_number CHAR(36) PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 decision_id BIGINT UNSIGNED NOT NULL,
 issuer_id CHAR(36) NOT NULL,
 pdf LONGBLOB NOT NULL,
 signatories JSON NULL,
 issued_at DATETIME(3) NOT NULL,
 revoked_at DATETIME(3) NOT NULL,
 revocation_reason VARCHAR(1000),
 replacement_number CHAR(36) NOT NULL UNIQUE,
 reissued_by CHAR(36) NOT NULL,
 reissued_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 reissue_reason VARCHAR(1000) NOT NULL,
 INDEX(application_id),
 FOREIGN KEY(application_id) REFERENCES applications(id) ON DELETE CASCADE
);
