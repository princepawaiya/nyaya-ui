-- Additive enum extension; existing quarantined and unscanned files remain blocked.
-- Only an integrated trusted scanner may set scanned_clean. Never set it manually.
ALTER TABLE application_documents MODIFY COLUMN review_status ENUM('quarantined','rejected','reviewed_unscanned','scanned_clean') NOT NULL DEFAULT 'quarantined';
