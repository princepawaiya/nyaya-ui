-- Additive only. Existing historical decisions retain NULL snapshots.
ALTER TABLE institutional_decisions ADD COLUMN IF NOT EXISTS approver_role VARCHAR(32) NULL;
ALTER TABLE institutional_decisions ADD COLUMN IF NOT EXISTS approver_name VARCHAR(255) NULL;
