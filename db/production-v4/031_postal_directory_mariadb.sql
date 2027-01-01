-- Independent postal directory.
-- No applicant personal information is stored here.
CREATE TABLE IF NOT EXISTS postal_directory (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    pin_code CHAR(6) NOT NULL,
    state_name VARCHAR(120) NOT NULL,
    city_name VARCHAR(120) NOT NULL,
    locality_name VARCHAR(160) NOT NULL DEFAULT '',
    source_type ENUM('official','manual') NOT NULL,
    verification_status ENUM('pending','verified','rejected')
        NOT NULL DEFAULT 'pending',
    source_reference VARCHAR(255) DEFAULT NULL,
    created_at DATETIME(3) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_postal_location
        (pin_code,state_name,city_name,locality_name),
    KEY idx_postal_lookup
        (pin_code,verification_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
