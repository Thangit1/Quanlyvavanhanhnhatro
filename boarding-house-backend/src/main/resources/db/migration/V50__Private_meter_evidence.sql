CREATE TABLE meter_evidence_counters (
    code_date DATE NOT NULL,
    meter_type VARCHAR(20) NOT NULL,
    last_number SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY(code_date,meter_type),
    CHECK(meter_type IN ('ELECTRICITY','WATER')),
    CHECK(last_number<=9999)
) ENGINE=InnoDB;

ALTER TABLE rooms ADD UNIQUE KEY uk_rooms_property_id(property_id,id);

CREATE TABLE meter_evidence_files (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    evidence_code VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    property_id BIGINT UNSIGNED NOT NULL,
    room_id BIGINT UNSIGNED NOT NULL,
    meter_type VARCHAR(20) NOT NULL,
    purpose VARCHAR(20) NOT NULL,
    stage VARCHAR(20) NOT NULL,
    event_id BIGINT UNSIGNED NULL,
    original_name VARCHAR(180) NOT NULL,
    mime_type VARCHAR(80) NOT NULL,
    file_content MEDIUMBLOB NULL,
    file_size INT UNSIGNED NOT NULL,
    content_hash CHAR(64) NOT NULL,
    request_key VARCHAR(100) NOT NULL,
    uploaded_by BIGINT UNSIGNED NOT NULL,
    uploaded_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    expires_at DATETIME(6) NOT NULL,
    state VARCHAR(12) NOT NULL DEFAULT 'PENDING',
    UNIQUE KEY uk_meter_evidence_code(evidence_code),
    UNIQUE KEY uk_meter_evidence_retry(uploaded_by,request_key),
    UNIQUE KEY uk_meter_evidence_event_stage(event_id,stage),
    INDEX idx_meter_evidence_event(event_id,id),
    INDEX idx_meter_evidence_expiry(state,expires_at,id),
    INDEX idx_meter_evidence_pending(uploaded_by,room_id,state,id),
    CONSTRAINT fk_meter_evidence_room FOREIGN KEY(property_id,room_id) REFERENCES rooms(property_id,id),
    CONSTRAINT fk_meter_evidence_event FOREIGN KEY(event_id) REFERENCES utility_meter_events(id),
    CONSTRAINT fk_meter_evidence_actor FOREIGN KEY(uploaded_by) REFERENCES users(id),
    CHECK(meter_type IN ('ELECTRICITY','WATER')),
    CHECK(purpose IN ('INITIAL','REPLACEMENT','ONBOARDING')),
    CHECK(stage IN ('INSTALLATION','REMOVAL')),
    CHECK(file_size>0 AND file_size<=5242880),
    CHECK((state='BOUND' AND event_id IS NOT NULL AND file_content IS NOT NULL)
       OR (state='PENDING' AND event_id IS NULL AND file_content IS NOT NULL)
       OR (state IN ('DELETED','EXPIRED') AND event_id IS NULL AND file_content IS NULL))
) ENGINE=InnoDB;
