-- Additive schema. No candidate assessment is enabled by this migration.
CREATE TABLE IF NOT EXISTS assessment_question_versions (
 question_id CHAR(36) NOT NULL,
 version INT UNSIGNED NOT NULL,
 category ENUM('arbitration_act','arbitration_rules','mediation_odr','empanelment','ethics') NOT NULL,
 difficulty ENUM('basic','intermediate','advanced') NOT NULL,
 question_json JSON NOT NULL,
 review_status ENUM('draft','approved','retired') NOT NULL DEFAULT 'draft',
 created_by CHAR(36) NOT NULL,
 approved_by CHAR(36) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 approved_at DATETIME(3) NULL,
 PRIMARY KEY(question_id,version),
 FOREIGN KEY(created_by) REFERENCES admin_accounts(id),
 FOREIGN KEY(approved_by) REFERENCES admin_accounts(id),
 INDEX(review_status,category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
CREATE TABLE IF NOT EXISTS official_assessment_attempts (
 id CHAR(36) PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 attempt_number INT UNSIGNED NOT NULL,
 authorized_by CHAR(36) NOT NULL,
 rules_version VARCHAR(100) NOT NULL,
 paper_json JSON NOT NULL,
 state ENUM('authorized','started','submitted','expired','revoked') NOT NULL DEFAULT 'authorized',
 authorized_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 started_at DATETIME(3) NULL,
 expires_at DATETIME(3) NULL,
 submitted_at DATETIME(3) NULL,
 answers_json JSON NULL,
 score INT UNSIGNED NULL,
 assessment_record_id BIGINT UNSIGNED NULL,
 UNIQUE KEY(application_id,attempt_number),
 UNIQUE KEY(assessment_record_id),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(authorized_by) REFERENCES admin_accounts(id),
 FOREIGN KEY(assessment_record_id) REFERENCES application_assessment_records(id),
 CHECK(score IS NULL OR score<=20)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
