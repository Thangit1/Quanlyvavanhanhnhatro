-- Additive only. Existing proposals remain historical total snapshots; no data is deleted/reclassified.
ALTER TABLE maintenance_costs
 ADD COLUMN proposal_kind VARCHAR(30) NOT NULL DEFAULT 'LEGACY_TOTAL',
 ADD COLUMN submission_fingerprint CHAR(64) NULL,
 ADD CONSTRAINT chk_maintenance_proposal_kind CHECK (proposal_kind IN ('LEGACY_TOTAL','ADDITIONAL')),
 ADD INDEX idx_maintenance_cost_submission (maintenance_request_id,submission_fingerprint);

CREATE TABLE maintenance_cost_items (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 cost_id BIGINT UNSIGNED NOT NULL,
 cost_type VARCHAR(30) NOT NULL,
 name VARCHAR(150) NOT NULL,
 quantity DECIMAL(12,2) NOT NULL,
 unit_price DECIMAL(15,2) NOT NULL,
 amount DECIMAL(15,2) NOT NULL,
 reason VARCHAR(1000) NOT NULL,
 CONSTRAINT fk_maintenance_cost_item_cost FOREIGN KEY (cost_id) REFERENCES maintenance_costs(id),
 CONSTRAINT chk_maintenance_cost_item_values CHECK (quantity > 0 AND unit_price >= 0 AND amount >= 0),
 CONSTRAINT chk_maintenance_cost_item_type CHECK (cost_type IN ('LABOR','MATERIAL','EXTERNAL_SERVICE','OTHER'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
