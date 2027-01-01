-- Additive invitation reference register.
-- Shares the application name sequence.
-- No existing records are modified.

CREATE TABLE IF NOT EXISTS invitation_display_references (
    draft_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    serial_number BIGINT UNSIGNED NOT NULL,
    display_reference VARCHAR(140) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (draft_id),
    UNIQUE KEY uq_invitation_display_reference (display_reference),
    UNIQUE KEY uq_invitation_name_serial (name_key,serial_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci;
