ALTER TABLE application_documents
 ADD COLUMN IF NOT EXISTS review_status ENUM('quarantined','rejected','reviewed_unscanned') NOT NULL DEFAULT 'quarantined',
 ADD COLUMN IF NOT EXISTS reviewed_at DATETIME(3) NULL,
 ADD COLUMN IF NOT EXISTS reviewed_by CHAR(36) NULL;
