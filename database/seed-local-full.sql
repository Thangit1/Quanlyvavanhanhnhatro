-- Seed dữ liệu thử nghiệm cục bộ cho SmartHome AI
-- Mật khẩu chung: Password@123
-- Hash BCrypt: $2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW

-- ĐỔI thành email tài khoản thật của bạn (tài khoản đã đăng ký trong app) trước khi chạy.
SET @user1_email = 'your_gmail@gmail.com' COLLATE utf8mb4_unicode_ci;

START TRANSACTION;
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 1. Tạo các tài khoản demo (nếu chưa có)
INSERT INTO users (email, phone, full_name, password_hash, status, created_at, updated_at)
VALUES 
('admin@smarthome.vn', '+84900000001', 'Admin Quản Trị', '$2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW', 'ACTIVE', NOW(6), NOW(6))
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'ACTIVE';

INSERT INTO users (email, phone, full_name, password_hash, status, created_at, updated_at)
VALUES 
('owner@smarthome.vn', '+84900000002', 'Nguyễn Văn Chủ', '$2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW', 'ACTIVE', NOW(6), NOW(6))
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'ACTIVE';

INSERT INTO users (email, phone, full_name, password_hash, status, created_at, updated_at)
VALUES 
('manager@smarthome.vn', '+84900000003', 'Trần Thị Quản Lý', '$2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW', 'ACTIVE', NOW(6), NOW(6))
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'ACTIVE';

INSERT INTO users (email, phone, full_name, password_hash, status, created_at, updated_at)
VALUES 
('accountant@smarthome.vn', '+84900000004', 'Lê Kế Toán', '$2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW', 'ACTIVE', NOW(6), NOW(6))
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'ACTIVE';

INSERT INTO users (email, phone, full_name, password_hash, status, created_at, updated_at)
VALUES 
('technician@smarthome.vn', '+84900000005', 'Phạm Kỹ Thuật', '$2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW', 'ACTIVE', NOW(6), NOW(6))
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'ACTIVE';

INSERT INTO users (email, phone, full_name, password_hash, status, created_at, updated_at)
VALUES 
('tenant@smarthome.vn', '+84900000006', 'Hoàng Thuê Trọ', '$2a$10$.R5WAWpmKOIXM2mGWO5zgOhueEIz2yBJK8iqqTTtJyGm15iRMklPW', 'ACTIVE', NOW(6), NOW(6))
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'ACTIVE';

-- 2. Gán Role. Trigger trên user_roles cập nhật users, nên KHÔNG được INSERT ... SELECT FROM users;
--    lấy id vào biến trước rồi chỉ SELECT từ roles.
SET @owner_id = (SELECT id FROM users WHERE email = 'owner@smarthome.vn' LIMIT 1);
SET @user1_id = (SELECT id FROM users WHERE email = @user1_email LIMIT 1);
SET @admin_id = (SELECT id FROM users WHERE email = 'admin@smarthome.vn' LIMIT 1);
SET @manager_id = (SELECT id FROM users WHERE email = 'manager@smarthome.vn' LIMIT 1);
SET @accountant_id = (SELECT id FROM users WHERE email = 'accountant@smarthome.vn' LIMIT 1);
SET @technician_id = (SELECT id FROM users WHERE email = 'technician@smarthome.vn' LIMIT 1);
SET @tenant_id = (SELECT id FROM users WHERE email = 'tenant@smarthome.vn' LIMIT 1);

INSERT IGNORE INTO user_roles (user_id, role_id) SELECT @user1_id, r.id FROM roles r WHERE @user1_id IS NOT NULL;
INSERT IGNORE INTO user_roles (user_id, role_id) SELECT @admin_id, r.id FROM roles r WHERE r.code = 'ADMIN';
INSERT IGNORE INTO user_roles (user_id, role_id) SELECT @owner_id, r.id FROM roles r WHERE r.code = 'OWNER';
INSERT IGNORE INTO user_roles (user_id, role_id) SELECT @manager_id, r.id FROM roles r WHERE r.code = 'MANAGER';
INSERT IGNORE INTO user_roles (user_id, role_id) SELECT @accountant_id, r.id FROM roles r WHERE r.code = 'ACCOUNTANT';
INSERT IGNORE INTO user_roles (user_id, role_id) SELECT @technician_id, r.id FROM roles r WHERE r.code = 'TECHNICIAN';
INSERT IGNORE INTO user_roles (user_id, role_id) SELECT @tenant_id, r.id FROM roles r WHERE r.code = 'TENANT';

-- 3. Liên kết nhân sự vào Owner (owner_staff_members)
INSERT IGNORE INTO owner_staff_members (owner_id, user_id, role_code)
VALUES 
(@owner_id, @manager_id, 'MANAGER'),
(@owner_id, @accountant_id, 'ACCOUNTANT'),
(@owner_id, @technician_id, 'TECHNICIAN'),
(@owner_id, @tenant_id, 'TENANT');

-- Nhân sự chỉ thuộc MỘT chủ nhà (OwnerAccountsService.exclusiveStaff); không gắn thêm cho tài khoản chính.
-- Quyền cho demo AI điện nước (quản lý FINANCE_READ, kế toán được giao nhà trọ) cấp qua API
-- PUT /api/owner/accounts/{id}/assignments — xem docs/bo-nho/ghi-chu/kiem-tra-tich-hop.md.

-- 4. Tạo nhà trọ (Properties)
INSERT INTO properties (code, owner_id, name, type, address, phone, email, status)
VALUES 
('SH-CG-01', @owner_id, 'Nhà trọ SmartHome Cầu Giấy', 'BOARDING_HOUSE', 'Số 12 Ngõ 165 Cầu Giấy, Cầu Giấy, Hà Nội', '0900000002', 'owner@smarthome.vn', 'ACTIVE'),
('SH-TX-01', @owner_id, 'Nhà trọ SmartHome Thanh Xuân', 'BOARDING_HOUSE', 'Số 45 Nguyễn Trãi, Thanh Xuân, Hà Nội', '0900000002', 'owner@smarthome.vn', 'ACTIVE')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO properties (code, owner_id, name, type, address, phone, email, status)
SELECT CONCAT('SH-USER1-', @user1_id), @user1_id, 'Nhà trọ SmartHome Mỹ Đình', 'BOARDING_HOUSE', 'Số 88 Lê Đức Thọ, Nam Từ Liêm, Hà Nội', '0900000007', @user1_email, 'ACTIVE'
FROM users WHERE id = @user1_id
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- 5. Gán quản lý cho nhà trọ
SET @prop_cg_id = (SELECT id FROM properties WHERE code = 'SH-CG-01' LIMIT 1);
SET @prop_tx_id = (SELECT id FROM properties WHERE code = 'SH-TX-01' LIMIT 1);

INSERT IGNORE INTO property_managers (property_id, manager_id, is_primary)
VALUES 
(@prop_cg_id, @manager_id, 1),
(@prop_tx_id, @manager_id, 1);

-- 6. Tạo phòng trọ (Rooms) cho Nhà trọ Cầu Giấy
INSERT INTO rooms (property_id, code, name, room_type, area, monthly_rent, deposit_amount, capacity, status, building_name, floor_name)
VALUES 
(@prop_cg_id, 'P101', 'Phòng 101 - Khép kín', 'Studio', 25.00, 3500000.00, 3500000.00, 2, 'OCCUPIED', 'Tòa A', 'Tầng 1'),
(@prop_cg_id, 'P102', 'Phòng 102 - Khép kín', 'Studio', 22.00, 3200000.00, 3200000.00, 2, 'VACANT', 'Tòa A', 'Tầng 1'),
(@prop_cg_id, 'P103', 'Phòng 103 - Gác xép', 'Studio có gác', 28.00, 3800000.00, 3800000.00, 3, 'VACANT', 'Tòa A', 'Tầng 1'),
(@prop_cg_id, 'P201', 'Phòng 201 - Ban công', '1 Ngủ 1 Khách', 35.00, 4500000.00, 4500000.00, 3, 'OCCUPIED', 'Tòa A', 'Tầng 2'),
(@prop_cg_id, 'P202', 'Phòng 202 - Studio', 'Studio', 24.00, 3400000.00, 3400000.00, 2, 'MAINTENANCE', 'Tòa A', 'Tầng 2'),
(@prop_cg_id, 'P203', 'Phòng 203 - Studio', 'Studio', 26.00, 3600000.00, 3600000.00, 2, 'RESERVED', 'Tòa A', 'Tầng 2')
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- 7. Tạo hồ sơ người thuê (tenant_profiles)
INSERT INTO tenant_profiles (tenant_code, user_id, full_name, phone, email, date_of_birth, gender, permanent_address, identity_type, identity_number, status, profile_status)
VALUES 
('TN-00001', @tenant_id, 'Hoàng Thuê Trọ', '+84900000006', 'tenant@smarthome.vn', '2000-05-15', 'MALE', 'Phường Tiền Phong, TP Thái Bình', 'CCCD', '034200012345', 'ACTIVE', 'COMPLETE')
ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);

SET @tenant_profile_id = (SELECT id FROM tenant_profiles WHERE tenant_code = 'TN-00001' LIMIT 1);
SET @room_101_id = (SELECT id FROM rooms WHERE property_id = @prop_cg_id AND code = 'P101' LIMIT 1);

-- 8. Tạo Hợp đồng thuê mẫu (contracts)
INSERT INTO contracts (room_id, tenant_id, tenant_profile_id, code, contract_type, start_date, end_date, deposit_amount, agreed_monthly_rent, occupant_count, status, payment_cycle, payment_due_day)
VALUES 
(@room_101_id, @tenant_id, @tenant_profile_id, 'HD-2026-P101', 'FIXED_TERM', DATE_SUB(CURDATE(), INTERVAL 2 MONTH), DATE_ADD(CURDATE(), INTERVAL 10 MONTH), 3500000.00, 3500000.00, 2, 'ACTIVE', 'MONTHLY', 5)
ON DUPLICATE KEY UPDATE status = 'ACTIVE';

SET @contract_id = (SELECT id FROM contracts WHERE code = 'HD-2026-P101' LIMIT 1);

-- Dịch vụ tính theo hợp đồng
INSERT INTO contract_utility_rates (contract_id, code, name, calculation_method, unit_price, unit, effective_date)
VALUES 
(@contract_id, 'ELECTRICITY', 'Tiền điện sinh hoạt', 'METER', 3800.00, 'kWh', CURDATE()),
(@contract_id, 'WATER', 'Tiền nước sinh hoạt', 'METER', 28000.00, 'm3', CURDATE())
ON DUPLICATE KEY UPDATE unit_price = VALUES(unit_price);

-- contract_services không có khóa duy nhất: chỉ thêm khi chưa có (chạy lại seed không nhân đôi).
INSERT INTO contract_services (contract_id, code, name, calculation_method, unit_price, billing_cycle, effective_date)
SELECT @contract_id, 'INTERNET', 'Internet cáp quang', 'FIXED', 100000.00, 'MONTHLY', CURDATE() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM contract_services WHERE contract_id = @contract_id AND code = 'INTERNET');
INSERT INTO contract_services (contract_id, code, name, calculation_method, unit_price, billing_cycle, effective_date)
SELECT @contract_id, 'CLEANING', 'Vệ sinh & rác thải', 'FIXED', 50000.00, 'MONTHLY', CURDATE() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM contract_services WHERE contract_id = @contract_id AND code = 'CLEANING');

-- 8a. Liên kết cư trú cho người thuê demo (màn Người ở cùng, danh sách người thuê của chủ nhà cần bản ghi này).
UPDATE tenant_profiles SET management_property_id = @prop_cg_id WHERE id = @tenant_profile_id;
INSERT INTO tenant_residences (tenant_profile_id, property_id, room_id, contract_id, residence_role, status, move_in_date, created_by)
SELECT @tenant_profile_id, @prop_cg_id, @room_101_id, @contract_id, 'REPRESENTATIVE', 'ACTIVE', DATE_SUB(CURDATE(), INTERVAL 2 MONTH), @owner_id FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM tenant_residences WHERE tenant_profile_id = @tenant_profile_id AND status = 'ACTIVE');

-- 8a'. Hồ sơ kế toán (cổng kế toán yêu cầu accountant_profiles) + giao nhà trọ SH-CG-01.
INSERT INTO accountant_profiles (user_id, employee_code)
SELECT @accountant_id, 'KT-DEMO-01' FROM DUAL
WHERE @accountant_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM accountant_profiles WHERE user_id = @accountant_id);
INSERT IGNORE INTO accountant_property_assignments (accountant_id, property_id, granted_by)
SELECT @accountant_id, @prop_cg_id, @owner_id FROM DUAL WHERE @accountant_id IS NOT NULL;

-- 8a''. Hồ sơ kỹ thuật viên + giao cả 2 nhà trọ: quản lý chỉ phân công được kỹ thuật viên đã được giao nhà trọ đó.
INSERT INTO technician_profiles (user_id, employee_code, expertise)
SELECT @technician_id, 'KTV-DEMO-01', 'Điện, nước, điều hòa' FROM DUAL
WHERE @technician_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM technician_profiles WHERE user_id = @technician_id);
INSERT IGNORE INTO technician_property_assignments (technician_id, property_id, granted_by)
SELECT @technician_id, p.id, @owner_id FROM properties p
WHERE @technician_id IS NOT NULL AND p.id IN (@prop_cg_id, @prop_tx_id);

-- 8b. Dữ liệu điện nước để demo AI giải thích bất thường (màn Điện nước cần: nhận phòng, công tơ, mốc bàn giao).
--     Tháng trước: điện 95 kWh, nước 4 m3 (đã chốt). Tháng này: điện 405 kWh (> 3 lần) và nước 0 m3 → 2 cảnh báo.
SET @prev_period = DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-01');
SET @cur_period = DATE_FORMAT(CURDATE(), '%Y-%m-01');
INSERT INTO rental_checkins (contract_id, scheduled_date, actual_checkin_at, status, identity_verified, contract_verified, deposit_verified, electricity_reading, water_reading, keys_cards_count, note, created_by, completed_by)
SELECT @contract_id, c.start_date, TIMESTAMP(c.start_date, '09:00:00'), 'COMPLETED', 1, 1, 1, 1000, 200, 2, 'Demo: nhận phòng P101', @owner_id, @owner_id
FROM contracts c WHERE c.id = @contract_id AND NOT EXISTS (SELECT 1 FROM rental_checkins ci WHERE ci.contract_id = @contract_id);
SET @checkin_id = (SELECT id FROM rental_checkins WHERE contract_id = @contract_id ORDER BY id LIMIT 1);
INSERT INTO utility_meters (room_id, meter_type, meter_code, current_reading, reading_date, status)
SELECT @room_101_id, t.meter_type, t.meter_code, t.reading, @cur_period, 'ACTIVE'
FROM (SELECT 'ELECTRICITY' meter_type, 'P101-DIEN' meter_code, 1500 reading UNION ALL SELECT 'WATER', 'P101-NUOC', 204) t
WHERE NOT EXISTS (SELECT 1 FROM utility_meters m WHERE m.room_id = @room_101_id AND m.meter_type = t.meter_type AND m.status = 'ACTIVE');
SET @meter_e = (SELECT id FROM utility_meters WHERE room_id = @room_101_id AND meter_type = 'ELECTRICITY' AND status = 'ACTIVE' LIMIT 1);
SET @meter_w = (SELECT id FROM utility_meters WHERE room_id = @room_101_id AND meter_type = 'WATER' AND status = 'ACTIVE' LIMIT 1);
INSERT IGNORE INTO contract_meter_baselines (contract_id, meter_type, checkin_id, meter_id, meter_code, reading, recorded_by)
VALUES (@contract_id, 'ELECTRICITY', @checkin_id, @meter_e, 'P101-DIEN', 1000, @owner_id),
       (@contract_id, 'WATER', @checkin_id, @meter_w, 'P101-NUOC', 200, @owner_id);
INSERT IGNORE INTO utility_readings (contract_id, billing_period, electricity_previous, electricity_current, electricity_consumption, water_previous, water_current, water_consumption, reading_status)
VALUES (@contract_id, @prev_period, 1000, 1095, 95, 200, 204, 4, 'CONFIRMED'),
       (@contract_id, @cur_period, 1095, 1500, 405, 204, 204, 0, 'CONFIRMED');

-- 9. Tạo Hóa đơn mẫu (invoices)
INSERT INTO invoices (property_id, room_id, tenant_id, contract_id, code, billing_period, subtotal_amount, total_amount, remaining_amount, paid_amount, due_date, status)
VALUES 
(@prop_cg_id, @room_101_id, @tenant_id, @contract_id, CONCAT('INV-', DATE_FORMAT(CURDATE(), '%Y%m'), '-P101'), DATE_FORMAT(CURDATE(), '%Y-%m-01'), 4150000.00, 4150000.00, 4150000.00, 0.00, DATE_ADD(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 DAY), 'ISSUED')
ON DUPLICATE KEY UPDATE status = VALUES(status), room_id = VALUES(room_id), tenant_id = VALUES(tenant_id),
  subtotal_amount = VALUES(subtotal_amount), remaining_amount = VALUES(total_amount) - paid_amount;

COMMIT;
SELECT 'Seed dev data successfully!' AS result;
