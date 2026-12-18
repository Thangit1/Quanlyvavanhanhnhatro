-- Additive: historical postings and identifiers are deliberately unchanged.
ALTER TABLE deposit_transactions
 ADD confirmation_mode VARCHAR(12) NULL,
 ADD confirmed_by BIGINT UNSIGNED NULL,
 ADD confirmed_at DATETIME(6) NULL,
 ADD FOREIGN KEY(confirmed_by) REFERENCES users(id),
 ADD CHECK(confirmation_mode IS NULL OR confirmation_mode='MANUAL');
ALTER TABLE deposit_transfer_requests
 MODIFY bank_reference VARCHAR(100) NULL,
 ADD payment_method VARCHAR(20) NULL,
 ADD occurred_at DATETIME(6) NULL,
 ADD actual_confirmed_amount DECIMAL(15,2) NULL,
 ADD version BIGINT NOT NULL DEFAULT 0,
 ADD review_hash CHAR(64) NULL,
 ADD CHECK(payment_method IS NULL OR payment_method IN ('CASH','BANK_TRANSFER')),
 ADD CHECK(actual_confirmed_amount IS NULL OR actual_confirmed_amount>0);
CREATE TABLE deposit_document_counters (
 code_date DATE NOT NULL, code_kind VARCHAR(10) NOT NULL,
 last_number BIGINT NOT NULL DEFAULT 0,
 PRIMARY KEY(code_date,code_kind),
 CHECK(code_kind IN ('PTC','PCC','DCC','IMAGE')), CHECK(last_number>=0)
) ENGINE=InnoDB;
CREATE TABLE deposit_evidence_files (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 evidence_code VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 deposit_id BIGINT UNSIGNED NOT NULL, property_id BIGINT UNSIGNED NOT NULL,
 owner_id BIGINT UNSIGNED NOT NULL,
 contract_id BIGINT UNSIGNED NULL, booking_id BIGINT UNSIGNED NULL,
 original_name VARCHAR(180) NOT NULL, mime_type VARCHAR(80) NOT NULL,
 file_content MEDIUMBLOB NULL, file_size INT UNSIGNED NOT NULL,
 content_hash CHAR(64) NOT NULL,
 bound_hash CHAR(64) GENERATED ALWAYS AS (CASE WHEN state='BOUND' THEN content_hash ELSE NULL END) STORED,
 request_key VARCHAR(100) NOT NULL,
 uploaded_by BIGINT UNSIGNED NOT NULL, uploaded_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 expires_at DATETIME(6) NOT NULL, state VARCHAR(12) NOT NULL DEFAULT 'PENDING',
 UNIQUE KEY uq_deposit_image_retry(uploaded_by,request_key),
 INDEX idx_deposit_image_expiry(state,expires_at,id),
 INDEX idx_deposit_image_hash(owner_id,content_hash,state),
 UNIQUE KEY uq_deposit_confirmed_image(owner_id,bound_hash),
 FOREIGN KEY(deposit_id) REFERENCES tenant_deposits(id),
 FOREIGN KEY(property_id) REFERENCES properties(id), FOREIGN KEY(owner_id) REFERENCES users(id),
 FOREIGN KEY(contract_id) REFERENCES contracts(id), FOREIGN KEY(booking_id) REFERENCES rental_bookings(id),
 FOREIGN KEY(uploaded_by) REFERENCES users(id),
 CHECK(file_size BETWEEN 1 AND 5242880),
 CHECK((state IN ('PENDING','SUBMITTED','BOUND') AND file_content IS NOT NULL)
 OR (state IN ('DELETED','EXPIRED') AND file_content IS NULL))
) ENGINE=InnoDB;
CREATE TABLE deposit_evidence_links (
 evidence_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 request_id BIGINT UNSIGNED NULL, transaction_id BIGINT UNSIGNED NULL,
 FOREIGN KEY(evidence_id) REFERENCES deposit_evidence_files(id),
 FOREIGN KEY(request_id) REFERENCES deposit_transfer_requests(id),
 FOREIGN KEY(transaction_id) REFERENCES deposit_transactions(id),
 INDEX idx_deposit_images_request(request_id), INDEX idx_deposit_images_transaction(transaction_id),
 CHECK(request_id IS NOT NULL OR transaction_id IS NOT NULL)
) ENGINE=InnoDB;
CREATE TABLE deposit_upload_parts (
 uploaded_by BIGINT UNSIGNED NOT NULL, request_key VARCHAR(100) NOT NULL,
 part_index INT UNSIGNED NOT NULL, deposit_id BIGINT UNSIGNED NOT NULL,
 original_name VARCHAR(180) NOT NULL, mime_type VARCHAR(80) NOT NULL,
 total_parts INT UNSIGNED NOT NULL, expected_hash CHAR(64) NOT NULL,
 part_hash CHAR(64) NOT NULL, file_content MEDIUMBLOB NOT NULL, expires_at DATETIME(6) NOT NULL,
 PRIMARY KEY(uploaded_by,request_key,part_index), INDEX idx_deposit_parts_expiry(expires_at),
 FOREIGN KEY(uploaded_by) REFERENCES users(id), FOREIGN KEY(deposit_id) REFERENCES tenant_deposits(id),
 CHECK(total_parts BETWEEN 1 AND 5 AND part_index<total_parts),
 CHECK(OCTET_LENGTH(file_content) BETWEEN 1 AND 1048576)
) ENGINE=InnoDB;
CREATE TABLE deposit_transfer_documents (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 out_transaction_id BIGINT UNSIGNED NOT NULL UNIQUE,
 in_transaction_id BIGINT UNSIGNED NOT NULL UNIQUE,
 created_by BIGINT UNSIGNED NOT NULL, created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 FOREIGN KEY(out_transaction_id) REFERENCES deposit_transactions(id),
 FOREIGN KEY(in_transaction_id) REFERENCES deposit_transactions(id),
 FOREIGN KEY(created_by) REFERENCES users(id), CHECK(out_transaction_id<>in_transaction_id)
) ENGINE=InnoDB;
