CREATE TABLE handover_code_counters (
 code_date DATE NOT NULL,
 code_kind VARCHAR(10) NOT NULL,
 last_number BIGINT UNSIGNED NOT NULL DEFAULT 0,
 PRIMARY KEY(code_date,code_kind),
 CHECK(code_kind IN ('REPORT','IMAGE')),
 CHECK(last_number<=9223372036854775807)
) ENGINE=InnoDB;

ALTER TABLE handover_versions
 ADD report_code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL,
 ADD paper_reference VARCHAR(500) NULL,
 ADD UNIQUE KEY uk_handover_report_code(report_code);

CREATE TABLE handover_evidence_files (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 evidence_code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 contract_id BIGINT UNSIGNED NOT NULL,
 property_id BIGINT UNSIGNED NOT NULL,
 room_id BIGINT UNSIGNED NOT NULL,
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
 UNIQUE KEY uk_handover_evidence_code(evidence_code),
 UNIQUE KEY uk_handover_evidence_retry(uploaded_by,request_key),
 INDEX idx_handover_evidence_expiry(state,expires_at,id),
 INDEX idx_handover_evidence_contract(contract_id,state,id),
 FOREIGN KEY(contract_id) REFERENCES contracts(id),
 FOREIGN KEY(property_id,room_id) REFERENCES rooms(property_id,id),
 FOREIGN KEY(uploaded_by) REFERENCES users(id),
 CHECK(file_size>0 AND file_size<=5242880),
 CHECK((state IN ('BOUND','PENDING') AND file_content IS NOT NULL)
    OR (state IN ('DELETED','EXPIRED') AND file_content IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE handover_version_evidence (
 handover_version_id BIGINT UNSIGNED NOT NULL,
 evidence_id BIGINT UNSIGNED NOT NULL,
 display_order INT UNSIGNED NOT NULL,
 PRIMARY KEY(handover_version_id,evidence_id),
 UNIQUE KEY uk_handover_evidence_order(handover_version_id,display_order),
 FOREIGN KEY(handover_version_id) REFERENCES handover_versions(id),
 FOREIGN KEY(evidence_id) REFERENCES handover_evidence_files(id)
) ENGINE=InnoDB;

-- Small private transport parts avoid serverless request payload limits; never exposed as evidence.
CREATE TABLE handover_upload_parts (
 uploaded_by BIGINT UNSIGNED NOT NULL,
 request_key VARCHAR(100) NOT NULL,
 part_index INT UNSIGNED NOT NULL,
 contract_id BIGINT UNSIGNED NOT NULL,
 original_name VARCHAR(180) NOT NULL,
 mime_type VARCHAR(80) NOT NULL,
 total_parts INT UNSIGNED NOT NULL,
 expected_hash CHAR(64) NOT NULL,
 part_hash CHAR(64) NOT NULL,
 file_content MEDIUMBLOB NOT NULL,
 expires_at DATETIME(6) NOT NULL,
 PRIMARY KEY(uploaded_by,request_key,part_index),
 INDEX idx_handover_parts_expiry(expires_at),
 FOREIGN KEY(uploaded_by) REFERENCES users(id),
 FOREIGN KEY(contract_id) REFERENCES contracts(id),
 CHECK(total_parts BETWEEN 1 AND 5 AND part_index<total_parts),
 CHECK(OCTET_LENGTH(file_content) BETWEEN 1 AND 1048576)
) ENGINE=InnoDB;
