-- V4 Batch 9: durable dispatch claim; never apply to live production.
-- A claim is committed BEFORE any SMTP write. An interrupted claim is never automatically retried.
CREATE TABLE IF NOT EXISTS application_communication_deliveries (
 communication_id CHAR(36) PRIMARY KEY,
 state ENUM('claimed','accepted','suppressed','uncertain') NOT NULL,
 claimed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 completed_at DATETIME(3) NULL,
 reason_code VARCHAR(64) NULL,
 FOREIGN KEY(communication_id) REFERENCES application_communications(id)
) ENGINE=InnoDB;
