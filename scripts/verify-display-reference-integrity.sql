-- Read-only reference integrity verification.
-- Every issue_count must be zero before activation.

SELECT 'sequence_counter_inconsistency' AS check_name,
 COUNT(*) AS issue_count
FROM global_display_reference_registry g
LEFT JOIN application_name_sequences s
 ON s.name_key=g.name_key
WHERE s.name_key IS NULL
 OR s.last_serial<g.serial_number;

SELECT 'application_reservation_mismatch' AS check_name,
 COUNT(*) AS issue_count
FROM application_display_references a
LEFT JOIN global_display_reference_registry g
 ON g.record_type='application'
 AND g.record_id=a.application_id
 AND g.display_reference=a.display_reference
 AND g.name_key=a.name_key
 AND g.serial_number=a.serial_number
WHERE g.record_id IS NULL;

SELECT 'invitation_reservation_mismatch' AS check_name,
 COUNT(*) AS issue_count
FROM invitation_display_references i
LEFT JOIN global_display_reference_registry g
 ON g.record_type='invitation'
 AND g.record_id=i.draft_id
 AND g.display_reference=i.display_reference
 AND g.name_key=i.name_key
 AND g.serial_number=i.serial_number
WHERE g.record_id IS NULL;

SELECT 'cross_table_duplicate_reference' AS check_name,
 COUNT(*) AS issue_count
FROM application_display_references a
JOIN invitation_display_references i
 ON i.display_reference=a.display_reference;

SELECT 'cross_table_duplicate_sequence' AS check_name,
 COUNT(*) AS issue_count
FROM application_display_references a
JOIN invitation_display_references i
 ON i.name_key=a.name_key
 AND i.serial_number=a.serial_number;

SELECT 'orphan_registry_reservation' AS check_name,
 COUNT(*) AS issue_count
FROM global_display_reference_registry g
LEFT JOIN application_display_references a
 ON g.record_type='application'
 AND g.record_id=a.application_id
LEFT JOIN invitation_display_references i
 ON g.record_type='invitation'
 AND g.record_id=i.draft_id
WHERE a.application_id IS NULL
 AND i.draft_id IS NULL;
