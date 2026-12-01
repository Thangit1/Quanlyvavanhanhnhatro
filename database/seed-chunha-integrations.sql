-- Demo fixtures for the already configured owner chunha@smarthome.local.
-- Idempotent by stable email/code. Uses only synthetic addresses and phone numbers.
-- Does not alter integration configs or credentials. Run only against local/demo DB.
-- All demo passwords: Password@123 (BCrypt).
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
START TRANSACTION;

SET @owner_id := (SELECT id FROM users WHERE email='chunha@smarthome.local' AND status='ACTIVE' LIMIT 1);
SET @tenant_role_id := (SELECT id FROM roles WHERE code='TENANT' LIMIT 1);
SET @property_id := (SELECT id FROM properties WHERE owner_id=@owner_id AND status='ACTIVE' ORDER BY id LIMIT 1);
SET @actor_id := @owner_id;

-- Guard against accidentally creating fixtures under another owner or an empty DB.
SELECT IF(@owner_id IS NULL, 'ERROR: active chunha@smarthome.local OWNER required', 'Owner found') AS owner_check;
INSERT INTO users (email,phone,full_name,password_hash,status,created_at,updated_at)
SELECT x.email,x.phone,x.full_name,'$2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW','ACTIVE',NOW(6),NOW(6)
FROM (
  SELECT 'demo.thang.active@example.invalid' email,'+84980000101' phone,'Demo Tenant Active' full_name UNION ALL
  SELECT 'demo.thang.pending@example.invalid','+84980000102','Demo Tenant Pending' UNION ALL
  SELECT 'demo.thang.email@example.invalid','+84980000103','Demo Tenant Email Test'
) x
WHERE @owner_id IS NOT NULL
ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash),status='ACTIVE',full_name=VALUES(full_name);

SET @tenant1_id := (SELECT id FROM users WHERE email='demo.thang.active@example.invalid' LIMIT 1);
SET @tenant2_id := (SELECT id FROM users WHERE email='demo.thang.pending@example.invalid' LIMIT 1);
SET @tenant3_id := (SELECT id FROM users WHERE email='demo.thang.email@example.invalid' LIMIT 1);
INSERT IGNORE INTO user_roles(user_id,role_id) SELECT @tenant1_id,id FROM roles WHERE code='TENANT' AND @tenant1_id IS NOT NULL;
INSERT IGNORE INTO user_roles(user_id,role_id) SELECT @tenant2_id,id FROM roles WHERE code='TENANT' AND @tenant2_id IS NOT NULL;
INSERT IGNORE INTO user_roles(user_id,role_id) SELECT @tenant3_id,id FROM roles WHERE code='TENANT' AND @tenant3_id IS NOT NULL;

INSERT INTO tenant_profiles (tenant_code,user_id,full_name,date_of_birth,gender,phone,email,permanent_address,occupation,emergency_contact_name,emergency_contact_phone,identity_type,identity_number,status,profile_status,created_by)
SELECT CONCAT('CHUNHA-DEMO-',u.id),u.id,u.full_name,'1998-04-12','OTHER',u.phone,u.email,'Hà Nội','Nhân viên văn phòng','Người liên hệ demo','+84980000999','CCCD',CONCAT('DEMO-',LPAD(u.id,8,'0')),'ACTIVE','COMPLETE',@actor_id
FROM users u WHERE @owner_id IS NOT NULL AND u.email IN ('demo.thang.active@example.invalid','demo.thang.pending@example.invalid','demo.thang.email@example.invalid')
ON DUPLICATE KEY UPDATE full_name=VALUES(full_name),status='ACTIVE';

-- Select three vacant rooms of this owner's properties. Existing rooms and pricing are preserved.
SET @room1 := (SELECT r.id FROM rooms r JOIN properties p ON p.id=r.property_id WHERE p.owner_id=@owner_id AND r.status='VACANT' ORDER BY r.id LIMIT 1);
SET @room2 := (SELECT r.id FROM rooms r JOIN properties p ON p.id=r.property_id WHERE p.owner_id=@owner_id AND r.status='VACANT' AND r.id<>@room1 ORDER BY r.id LIMIT 1);
SET @room3 := (SELECT r.id FROM rooms r JOIN properties p ON p.id=r.property_id WHERE p.owner_id=@owner_id AND r.status='VACANT' AND r.id NOT IN (COALESCE(@room1,0),COALESCE(@room2,0)) ORDER BY r.id LIMIT 1);

-- One active renter with utilities, invoices, and payment history; two users remain available
-- for contract creation/email invitation and payment workflow testing through the UI.
SET @active_user := (SELECT id FROM users WHERE email='demo.thang.active@example.invalid');
SET @active_profile := (SELECT id FROM tenant_profiles WHERE user_id=@active_user LIMIT 1);
SET @contract_code := CONCAT('DEMO-CHUNHA-',@active_user);
INSERT INTO contracts (room_id,tenant_id,tenant_profile_id,code,contract_type,start_date,end_date,deposit_amount,agreed_monthly_rent,occupant_count,status,payment_cycle,payment_due_day)
SELECT @room1,@active_user,@active_profile,@contract_code, 'FIXED_TERM',DATE_SUB(CURDATE(),INTERVAL 2 MONTH),DATE_ADD(CURDATE(),INTERVAL 10 MONTH),r.monthly_rent,r.monthly_rent,1,'ACTIVE','MONTHLY',5
FROM rooms r WHERE @owner_id IS NOT NULL AND @room1 IS NOT NULL AND r.id=@room1 AND @active_profile IS NOT NULL
ON DUPLICATE KEY UPDATE status='ACTIVE';
SET @contract_id := (SELECT id FROM contracts WHERE code=@contract_code LIMIT 1);

INSERT INTO tenant_residences (tenant_profile_id,property_id,room_id,contract_id,residence_role,status,move_in_date,created_by)
SELECT @active_profile,r.property_id,@room1,@contract_id,'REPRESENTATIVE','ACTIVE',DATE_SUB(CURDATE(),INTERVAL 2 MONTH),@actor_id
FROM rooms r WHERE @contract_id IS NOT NULL AND r.id=@room1
AND NOT EXISTS(SELECT 1 FROM tenant_residences WHERE tenant_profile_id=@active_profile AND contract_id=@contract_id AND status='ACTIVE');

INSERT INTO contract_utility_rates (contract_id,code,name,calculation_method,unit_price,unit,effective_date)
SELECT @contract_id,'ELECTRICITY','Điện demo','METER',3800,'kWh',DATE_SUB(CURDATE(),INTERVAL 2 MONTH) FROM DUAL WHERE @contract_id IS NOT NULL
ON DUPLICATE KEY UPDATE unit_price=VALUES(unit_price);
INSERT INTO contract_utility_rates (contract_id,code,name,calculation_method,unit_price,unit,effective_date)
SELECT @contract_id,'WATER','Nước demo','METER',28000,'m3',DATE_SUB(CURDATE(),INTERVAL 2 MONTH) FROM DUAL WHERE @contract_id IS NOT NULL
ON DUPLICATE KEY UPDATE unit_price=VALUES(unit_price);

INSERT INTO utility_readings (contract_id,billing_period,electricity_previous,electricity_current,electricity_consumption,water_previous,water_current,water_consumption,reading_status)
SELECT @contract_id,DATE_FORMAT(DATE_SUB(CURDATE(),INTERVAL 1 MONTH),'%Y-%m-01'),1000,1095,95,200,204,4,'CONFIRMED' FROM DUAL WHERE @contract_id IS NOT NULL
ON DUPLICATE KEY UPDATE electricity_consumption=VALUES(electricity_consumption),water_consumption=VALUES(water_consumption);
INSERT INTO utility_readings (contract_id,billing_period,electricity_previous,electricity_current,electricity_consumption,water_previous,water_current,water_consumption,reading_status)
SELECT @contract_id,DATE_FORMAT(CURDATE(),'%Y-%m-01'),1095,1500,405,204,208,4,'CONFIRMED' FROM DUAL WHERE @contract_id IS NOT NULL
ON DUPLICATE KEY UPDATE electricity_consumption=VALUES(electricity_consumption),water_consumption=VALUES(water_consumption);

-- Outstanding invoice for unpaid/manual/gateway tests. Payment attempts are made through the app.
INSERT INTO invoices (property_id,room_id,tenant_id,contract_id,code,billing_period,subtotal_amount,total_amount,remaining_amount,paid_amount,due_date,status)
SELECT r.property_id,@room1,@active_user,@contract_id,CONCAT('DEMO-INV-',@active_user,'-',DATE_FORMAT(CURDATE(),'%Y%m')),DATE_FORMAT(CURDATE(),'%Y-%m-01'),r.monthly_rent,r.monthly_rent,r.monthly_rent,0,DATE_ADD(CURDATE(),INTERVAL 5 DAY),'ISSUED'
FROM rooms r WHERE @contract_id IS NOT NULL AND r.id=@room1
ON DUPLICATE KEY UPDATE status='ISSUED',remaining_amount=VALUES(remaining_amount);

-- Synthetic maintenance request for assistant questions and workflow testing.
INSERT INTO maintenance_requests (property_id,room_id,tenant_id,created_by,reporter_id,code,title,issue_type,priority,status)
SELECT r.property_id,@room1,@active_user,@active_user,@active_user,CONCAT('DEMO-MNT-',@active_user),'Ổ cắm điện phát tia lửa (demo)','ELECTRICAL','URGENT','NEW'
FROM rooms r WHERE @owner_id IS NOT NULL AND r.id=@room1
ON DUPLICATE KEY UPDATE title=VALUES(title),priority='URGENT',status='NEW';

COMMIT;
SELECT 'Demo tenant accounts' AS section,email FROM users WHERE email IN ('demo.thang.active@example.invalid','demo.thang.pending@example.invalid','demo.thang.email@example.invalid') ORDER BY email;
SELECT 'Available rooms to create further contracts' AS section,id,code,status FROM rooms WHERE id IN (@room1,@room2,@room3) ORDER BY id;
SELECT 'Demo active contract/invoice/maintenance' AS section,@contract_code AS contract_code,CONCAT('DEMO-INV-',@active_user,'-',DATE_FORMAT(CURDATE(),'%Y%m')) AS invoice_code,CONCAT('DEMO-MNT-',@active_user) AS maintenance_code;
