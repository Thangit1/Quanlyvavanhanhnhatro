-- Approved for isolated verification only; applying to the application DB is a separate operation.
-- Existing business codes, IDs, document snapshots and foreign keys remain unchanged.
ALTER TABLE contracts MODIFY code VARCHAR(128) NOT NULL;

CREATE TABLE contract_code_counters (
    code_prefix VARCHAR(110) NOT NULL PRIMARY KEY,
    last_number BIGINT UNSIGNED NOT NULL,
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    CONSTRAINT chk_contract_code_counter_range CHECK (last_number <= 9223372036854775807)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed only already readable numbered codes. UUID codes are never renamed.
-- Preflight must reject a legacy suffix outside signed BIGINT before production application.
INSERT INTO contract_code_counters(code_prefix,last_number)
SELECT UPPER(LEFT(code,CHAR_LENGTH(code)-CHAR_LENGTH(SUBSTRING_INDEX(code,'-',-1))-1)),
       MAX(CAST(SUBSTRING_INDEX(code,'-',-1) AS UNSIGNED))
FROM contracts
WHERE code REGEXP '^HD-[0-9]{4}-.+-[0-9]{3,}$'
GROUP BY UPPER(LEFT(code,CHAR_LENGTH(code)-CHAR_LENGTH(SUBSTRING_INDEX(code,'-',-1))-1));
