-- Independent name-based display reference sequences.
-- Existing application references remain unchanged.

CREATE TABLE IF NOT EXISTS application_name_sequences (
    name_key CHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    last_serial BIGINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (name_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;

CREATE TABLE IF NOT EXISTS application_display_references (
    application_id CHAR(36) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    name_key CHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    serial_number BIGINT UNSIGNED NOT NULL,
    display_reference VARCHAR(140) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    created_at DATETIME(3) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (application_id),
    UNIQUE KEY uq_display_reference (display_reference),
    UNIQUE KEY uq_name_serial (name_key,serial_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
