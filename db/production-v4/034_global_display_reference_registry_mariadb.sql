-- Global display reference reservation register.
-- Shared by application and invitation allocation.
-- Existing references and sequence counters remain unchanged.

CREATE TABLE IF NOT EXISTS global_display_reference_registry (
    display_reference VARCHAR(140) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    record_type ENUM('application','invitation') NOT NULL,
    record_id CHAR(36) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    name_key CHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    serial_number BIGINT UNSIGNED NOT NULL,
    created_at DATETIME(3) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (display_reference),

    UNIQUE KEY uq_global_record (
        record_type,record_id
    ),

    UNIQUE KEY uq_global_name_serial (
        name_key,serial_number
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
