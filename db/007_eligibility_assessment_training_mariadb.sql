-- Records evidence and determinations; does not establish substantive eligibility criteria.
CREATE TABLE IF NOT EXISTS application_eligibility_reviews (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 outcome ENUM('pending','clarification_required','eligible','ineligible') NOT NULL,
 reasons VARCHAR(4000) NOT NULL,
 rules_version VARCHAR(100) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id),
 INDEX(application_id,id)
);
CREATE TABLE IF NOT EXISTS application_assessment_records (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 outcome ENUM('pending','passed','failed','exempted') NOT NULL,
 score DECIMAL(10,2) NULL,
 maximum_score DECIMAL(10,2) NULL,
 reasons VARCHAR(4000) NOT NULL,
 authority_reference VARCHAR(255) NOT NULL,
 rules_version VARCHAR(100) NOT NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 CHECK ((score IS NULL AND maximum_score IS NULL) OR (score IS NOT NULL AND maximum_score IS NOT NULL AND maximum_score>0 AND score>=0 AND score<=maximum_score)),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id),
 INDEX(application_id,id)
);
CREATE TABLE IF NOT EXISTS application_training_records (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 outcome ENUM('pending','scheduled','completed','not_completed') NOT NULL,
 training_reference VARCHAR(255) NOT NULL,
 notes VARCHAR(4000) NOT NULL,
 completed_on DATE NULL,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 CHECK (outcome<>'completed' OR completed_on IS NOT NULL),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id),
 INDEX(application_id,id)
);
-- No automatic promotion, exemption, approval or certificate issuance.
