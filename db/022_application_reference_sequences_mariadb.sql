-- Independent annual counter; never delete or reset when applications are deleted.
CREATE TABLE IF NOT EXISTS application_reference_sequences (
 reference_year SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
 last_serial BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB;
