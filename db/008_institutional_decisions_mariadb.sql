-- Apply after 007. Provision authority assignments separately following approved governance rules.
CREATE TABLE IF NOT EXISTS institutional_authorities (
 application_id CHAR(36) NOT NULL,
 account_id CHAR(36) NOT NULL,
 authority_reference VARCHAR(255) NOT NULL,
 active BOOLEAN NOT NULL DEFAULT FALSE,
 PRIMARY KEY(application_id,account_id),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(account_id) REFERENCES admin_accounts(id)
);
CREATE TABLE IF NOT EXISTS institutional_decisions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 application_id CHAR(36) NOT NULL,
 officer_id CHAR(36) NOT NULL,
 outcome ENUM('approved','rejected','deferred') NOT NULL,
 authority_reference VARCHAR(255) NOT NULL,
 reasons VARCHAR(4000) NOT NULL,
 conflict_declaration VARCHAR(1000) NOT NULL,
 quorum_reference VARCHAR(255) NOT NULL,
 panel VARCHAR(255),
 panel_number VARCHAR(80) UNIQUE,
 starts_on DATE,
 ends_on DATE,
 recorded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(officer_id) REFERENCES admin_accounts(id),
 INDEX(application_id,id),
 CHECK ((outcome='approved' AND panel IS NOT NULL AND panel_number IS NOT NULL AND starts_on IS NOT NULL AND ends_on > starts_on) OR (outcome<>'approved' AND panel IS NULL AND panel_number IS NULL AND starts_on IS NULL AND ends_on IS NULL))
);
CREATE TABLE IF NOT EXISTS institutional_certificates (
 application_id CHAR(36) PRIMARY KEY,
 decision_id BIGINT UNSIGNED NOT NULL UNIQUE,
 issuer_id CHAR(36) NOT NULL,
 certificate_number CHAR(36) NOT NULL UNIQUE,
 pdf LONGBLOB NOT NULL,
 issued_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 revoked_at DATETIME(3),
 revocation_reason VARCHAR(1000),
 FOREIGN KEY(application_id) REFERENCES applications(id),
 FOREIGN KEY(decision_id) REFERENCES institutional_decisions(id),
 FOREIGN KEY(issuer_id) REFERENCES admin_accounts(id)
);
