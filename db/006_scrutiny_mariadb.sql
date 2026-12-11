CREATE TABLE IF NOT EXISTS application_scrutiny (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 outcome ENUM('pending_verification','clarification_required','ready_for_eligibility_review') NOT NULL,
 notes VARCHAR(2000) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (application_id) REFERENCES applications(id),
 FOREIGN KEY (officer_id) REFERENCES admin_accounts(id),
 INDEX (application_id, recorded_at)
);
-- Preliminary observations only; no eligibility or appointment decision.
