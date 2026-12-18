-- Read-only review before approving production V51. Select the intended application schema first.
START TRANSACTION READ ONLY;
SELECT DATABASE() selected_schema, COUNT(*) contract_count, COUNT(DISTINCT code) distinct_codes FROM contracts;
SELECT COLUMN_TYPE, CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='contracts' AND COLUMN_NAME='code';

-- Must return no rows: a pre-existing numbered code outside the supported monotonic range.
SELECT id,code FROM contracts
WHERE code REGEXP '^HD-[0-9]{4}-.+-[0-9]{3,}$'
AND (CHAR_LENGTH(TRIM(LEADING '0' FROM SUBSTRING_INDEX(code,'-',-1)))>19
 OR (CHAR_LENGTH(TRIM(LEADING '0' FROM SUBSTRING_INDEX(code,'-',-1)))=19
     AND TRIM(LEADING '0' FROM SUBSTRING_INDEX(code,'-',-1))>'9223372036854775807'));

-- Must return no rows. Current relationships reference contracts.id, not its business code.
SELECT TABLE_NAME,COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE
WHERE REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME='contracts' AND REFERENCED_COLUMN_NAME='code';

SELECT r.id room_id,p.id property_id FROM rooms r JOIN properties p ON p.id=r.property_id
WHERE TRIM(r.code)='' OR TRIM(p.code)='';
ROLLBACK;
