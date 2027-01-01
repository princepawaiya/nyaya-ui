-- Reconcile existing display references.
-- Preserve existing references and sequence counters.
-- Run with reference allocation suspended.
-- Duplicate conflicts must abort the transaction.

START TRANSACTION;

INSERT INTO global_display_reference_registry
(display_reference,record_type,record_id,
 name_key,serial_number,created_at)
SELECT
 a.display_reference,'application',a.application_id,
 a.name_key,a.serial_number,a.created_at
FROM application_display_references a
WHERE NOT EXISTS (
    SELECT 1
    FROM global_display_reference_registry g
    WHERE g.record_type='application'
      AND g.record_id=a.application_id
      AND g.display_reference=a.display_reference
      AND g.name_key=a.name_key
      AND g.serial_number=a.serial_number
);

INSERT INTO global_display_reference_registry
(display_reference,record_type,record_id,
 name_key,serial_number,created_at)
SELECT
 i.display_reference,'invitation',i.draft_id,
 i.name_key,i.serial_number,i.created_at
FROM invitation_display_references i
WHERE NOT EXISTS (
    SELECT 1
    FROM global_display_reference_registry g
    WHERE g.record_type='invitation'
      AND g.record_id=i.draft_id
      AND g.display_reference=i.display_reference
      AND g.name_key=i.name_key
      AND g.serial_number=i.serial_number
);

COMMIT;
