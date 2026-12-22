-- Additive only. Legacy plans stay manual until an operator explicitly enables automation.
ALTER TABLE preventive_maintenance_plans
 ADD room_id BIGINT UNSIGNED NULL,
 ADD asset_id BIGINT UNSIGNED NULL,
 ADD work_type VARCHAR(50) NOT NULL DEFAULT 'OTHER',
 ADD description TEXT NULL,
 ADD checklist_template JSON NULL,
 ADD priority VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
 ADD auto_create BOOLEAN NOT NULL DEFAULT FALSE,
 ADD cycle_anchor_date DATE NULL,
 ADD last_reminder_date DATE NULL,
 ADD last_completed_at DATETIME(6) NULL,
 ADD version BIGINT NOT NULL DEFAULT 0,
 ADD CONSTRAINT fk_preventive_room FOREIGN KEY(room_id) REFERENCES rooms(id),
 ADD CONSTRAINT fk_preventive_asset FOREIGN KEY(asset_id) REFERENCES room_assets(id),
 ADD INDEX idx_preventive_asset(asset_id,status),
 ADD INDEX idx_preventive_assignee(assignee_id,status,next_run_date);

ALTER TABLE maintenance_requests
 ADD preventive_plan_id BIGINT UNSIGNED NULL,
 ADD preventive_due_date DATE NULL,
 ADD CONSTRAINT fk_maintenance_preventive_plan FOREIGN KEY(preventive_plan_id) REFERENCES preventive_maintenance_plans(id),
 ADD UNIQUE KEY uk_preventive_request_cycle(preventive_plan_id,preventive_due_date);

CREATE TABLE preventive_plan_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 plan_id BIGINT UNSIGNED NOT NULL,
 action VARCHAR(40) NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL,
 description VARCHAR(1000) NOT NULL,
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 CONSTRAINT fk_preventive_event_plan FOREIGN KEY(plan_id) REFERENCES preventive_maintenance_plans(id),
 CONSTRAINT fk_preventive_event_actor FOREIGN KEY(actor_id) REFERENCES users(id),
 INDEX idx_preventive_event_plan(plan_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
