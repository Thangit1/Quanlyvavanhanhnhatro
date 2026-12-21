-- Additive metadata only. Never infer receipt/payment links for historical proofs.
ALTER TABLE tenant_payment_proofs
    ADD COLUMN version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN payment_id BIGINT UNSIGNED NULL,
    ADD COLUMN submission_key VARCHAR(100) NULL,
    ADD COLUMN submission_fingerprint CHAR(64) NULL,
    ADD COLUMN file_sha256 CHAR(64) NULL,
    ADD COLUMN review_key VARCHAR(100) NULL,
    ADD COLUMN review_note VARCHAR(500) NULL,
    MODIFY COLUMN rejection_reason VARCHAR(1000) NULL,
    ADD CONSTRAINT fk_payment_proof_confirmed_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
    ADD UNIQUE KEY uk_payment_proof_payment (payment_id),
    ADD UNIQUE KEY uk_payment_proof_submission (tenant_id, submission_key),
    ADD INDEX idx_payment_proof_pending (invoice_id, status, id);
