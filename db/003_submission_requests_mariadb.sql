CREATE TABLE IF NOT EXISTS submission_requests (
 request_id CHAR(36) PRIMARY KEY,
 application_id CHAR(36) UNIQUE,
 outcome ENUM('reserved','pending','committed','reconcile') NOT NULL DEFAULT 'reserved',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 INDEX submission_requests_outcome (outcome,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
