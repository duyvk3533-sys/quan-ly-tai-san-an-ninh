SET NAMES utf8mb4;
SET CHARACTER SET utf8mb4;

CREATE DATABASE IF NOT EXISTS security_asset_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE security_asset_db;

-- 1. Bảng người dùng (User)
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    full_name VARCHAR(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('admin', 'technician', 'staff') NOT NULL DEFAULT 'staff',
    department VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    phone VARCHAR(20) DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 2. Bảng danh mục thiết bị (Category)
CREATE TABLE IF NOT EXISTS categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci UNIQUE NOT NULL,
    description TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 3. Bảng tài sản / thiết bị an ninh (Asset)
CREATE TABLE IF NOT EXISTS assets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    asset_code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    category_id INT DEFAULT NULL,
    category VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    assigned_user_id INT DEFAULT NULL,
    location VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    status ENUM('active', 'maintenance', 'broken') NOT NULL DEFAULT 'active',
    purchase_date DATE DEFAULT NULL,
    warranty VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
    serial VARCHAR(100) DEFAULT NULL,
    description TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_assets_category FOREIGN KEY (category_id) REFERENCES categories(id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_assets_user FOREIGN KEY (assigned_user_id) REFERENCES users(id)
        ON DELETE SET NULL ON UPDATE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 4. Bảng nhật ký / lịch bảo trì (Maintenance)
CREATE TABLE IF NOT EXISTS maintenances (
    id INT AUTO_INCREMENT PRIMARY KEY,
    maintenance_code VARCHAR(50) UNIQUE NOT NULL,
    asset_id INT NOT NULL,
    technician_id INT DEFAULT NULL,
    title VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
    maintenance_type ENUM('routine', 'repair', 'inspection', 'replacement') NOT NULL DEFAULT 'routine',
    scheduled_date DATE NOT NULL,
    completed_date DATE DEFAULT NULL,
    status ENUM('pending', 'in-progress', 'done') NOT NULL DEFAULT 'pending',
    cost DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    notes TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_maintenances_asset FOREIGN KEY (asset_id) REFERENCES assets(id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_maintenances_technician FOREIGN KEY (technician_id) REFERENCES users(id)
        ON DELETE SET NULL ON UPDATE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seed Data: Users
INSERT INTO users (username, full_name, email, password_hash, role, department, phone, is_active) VALUES
('admin', 'Quản trị viên Hệ thống', 'admin@security-asset.local', '$2b$10$demoHashAdminSecurityAsset2026', 'admin', 'Phòng An ninh & Hạ tầng', '0901000001', TRUE),
('tech_nguyena', 'Nguyễn Văn A', 'nguyena@security-asset.local', '$2b$10$demoHashTechNguyenA2026', 'technician', 'Đội Kỹ thuật An ninh', '0901000002', TRUE),
('tech_tranb', 'Trần Văn B', 'tranb@security-asset.local', '$2b$10$demoHashTechTranB2026', 'technician', 'Đội Kỹ thuật An ninh', '0901000003', TRUE),
('tech_lec', 'Lê Thị C', 'lec@security-asset.local', '$2b$10$demoHashTechLeC2026', 'technician', 'Đội Bảo trì Cơ điện', '0901000004', TRUE),
('staff_guard1', 'Phạm Minh D', 'guard1@security-asset.local', '$2b$10$demoHashStaffGuard12026', 'staff', 'Tổ Bảo vệ Cổng chính', '0901000005', TRUE)
ON DUPLICATE KEY UPDATE
    full_name = VALUES(full_name),
    email = VALUES(email),
    role = VALUES(role),
    department = VALUES(department),
    phone = VALUES(phone),
    is_active = VALUES(is_active);

-- Seed Data: Categories
INSERT INTO categories (code, name, description) VALUES
('CAM', 'Camera', 'Hệ thống camera giám sát CCTV, IP, PTZ trong nhà và ngoài trời.'),
('ACC', 'Access Control', 'Thiết bị kiểm soát ra vào bằng thẻ từ, sinh trắc học và cổng barrier.'),
('SEN', 'Sensor', 'Cảm biến phát hiện khói, chuyển động, mở cửa và cảnh báo môi trường.'),
('NET', 'Network', 'Thiết bị hạ tầng mạng, Switch PoE, đầu ghi NVR và bộ lưu điện UPS.'),
('SEC', 'Security', 'Thiết bị báo động trung tâm, còi hú và đèn cảnh báo an ninh.')
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description);

-- Seed Data: Assets (15 thiết bị an ninh)
INSERT INTO assets (asset_code, name, category_id, category, assigned_user_id, location, status, purchase_date, warranty, serial, description) VALUES
('CAM-001', 'Camera an ninh sảnh chính', (SELECT id FROM categories WHERE code = 'CAM'), 'Camera', (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Tầng 1 - Sảnh chính', 'active', '2024-04-10', '24 tháng', 'CAM-2024-001', 'Camera giám sát ngoài trời, độ phân giải 4K, hỗ trợ hồng ngoại ban đêm.'),
('CAM-002', 'Camera PTZ bãi giữ xe A', (SELECT id FROM categories WHERE code = 'CAM'), 'Camera', (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Khu B - Bãi giữ xe A', 'active', '2024-06-15', '24 tháng', 'CAM-2024-002', 'Camera quay quét 360 độ theo dõi biển số và luồng phương tiện ra vào.'),
('CAM-003', 'Camera hành lang tầng 3', (SELECT id FROM categories WHERE code = 'CAM'), 'Camera', (SELECT id FROM users WHERE username = 'tech_tranb'), 'Tầng 3 - Hành lang Đông', 'maintenance', '2023-11-20', '24 tháng', 'CAM-2023-003', 'Camera dome trong nhà, đang kiểm tra lại tín hiệu PoE định kỳ.'),
('CAM-004', 'Camera cổng nhập hàng', (SELECT id FROM categories WHERE code = 'CAM'), 'Camera', (SELECT id FROM users WHERE username = 'tech_tranb'), 'Kho hàng - Cổng nhập', 'broken', '2022-05-12', '12 tháng', 'CAM-2022-004', 'Hỏng cảm biến hồng ngoại ban đêm, đang chờ linh kiện thay thế.'),
('ACC-001', 'Đầu đọc thẻ từ cổng A', (SELECT id FROM categories WHERE code = 'ACC'), 'Access Control', (SELECT id FROM users WHERE username = 'tech_tranb'), 'Cổng A - Lối vào', 'maintenance', '2023-08-15', '12 tháng', 'ACC-2023-007', 'Thiết bị kiểm soát ra vào khu vực chính, cần hiệu chỉnh lại đầu đọc RFID.'),
('ACC-002', 'Máy chấm công nhận diện khuôn mặt', (SELECT id FROM categories WHERE code = 'ACC'), 'Access Control', (SELECT id FROM users WHERE username = 'staff_guard1'), 'Tầng 1 - Cửa nhân viên', 'active', '2025-02-01', '24 tháng', 'ACC-2025-002', 'Thiết bị kiểm soát truy cập sinh trắc học tích hợp mở cửa tự động.'),
('ACC-003', 'Cổng xoay Barrier lối vào chính', (SELECT id FROM categories WHERE code = 'ACC'), 'Access Control', (SELECT id FROM users WHERE username = 'staff_guard1'), 'Cổng chính - Bảo vệ', 'active', '2024-09-10', '36 tháng', 'ACC-2024-019', 'Cổng kiểm soát người ra vào bằng thẻ từ và mã QR.'),
('SEN-042', 'Cảm biến khói kho hàng', (SELECT id FROM categories WHERE code = 'SEN'), 'Sensor', (SELECT id FROM users WHERE username = 'tech_lec'), 'Kho hàng - Phòng 2', 'active', '2025-01-18', '36 tháng', 'SEN-2025-042', 'Hệ thống cảnh báo khói và nhiệt độ kết nối trung tâm báo cháy.'),
('SEN-043', 'Cảm biến chuyển động phòng server', (SELECT id FROM categories WHERE code = 'SEN'), 'Sensor', (SELECT id FROM users WHERE username = 'tech_lec'), 'Tầng 2 - Phòng Server', 'active', '2024-12-05', '24 tháng', 'SEN-2024-043', 'Cảm biến hồng ngoại PIR phát hiện xâm nhập ngoài giờ làm việc.'),
('SEN-044', 'Cảm biến mở cửa tủ thiết bị', (SELECT id FROM categories WHERE code = 'SEN'), 'Sensor', (SELECT id FROM users WHERE username = 'tech_lec'), 'Tầng 2 - Tủ kỹ thuật', 'maintenance', '2023-07-22', '12 tháng', 'SEN-2023-044', 'Cảnh báo mở cửa trái phép, đang thay pin dự phòng.'),
('NET-011', 'Switch trung tâm', (SELECT id FROM categories WHERE code = 'NET'), 'Network', (SELECT id FROM users WHERE username = 'admin'), 'Tủ mạng tầng 2', 'broken', '2022-11-02', '6 tháng', 'NET-2022-011', 'Thiết bị chia mạng PoE 24 cổng cấp nguồn cho hệ thống camera đang lỗi nguồn.'),
('NET-012', 'Đầu ghi hình NVR 32 kênh', (SELECT id FROM categories WHERE code = 'NET'), 'Network', (SELECT id FROM users WHERE username = 'admin'), 'Phòng điều khiển trung tâm', 'active', '2024-08-14', '36 tháng', 'NET-2024-012', 'Lưu trữ dữ liệu video giám sát tập trung chuẩn RAID 5.'),
('NET-013', 'Bộ lưu điện UPS Rack 3kVA', (SELECT id FROM categories WHERE code = 'NET'), 'Network', (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Tầng 2 - Phòng Server', 'active', '2025-03-01', '24 tháng', 'NET-2025-013', 'Cung cấp nguồn dự phòng cho hệ thống an ninh và đầu ghi khi mất điện.'),
('SEC-001', 'Tủ trung tâm báo động GSM', (SELECT id FROM categories WHERE code = 'SEC'), 'Security', (SELECT id FROM users WHERE username = 'staff_guard1'), 'Phòng trực bảo vệ', 'active', '2024-03-25', '24 tháng', 'SEC-2024-001', 'Bộ điều khiển trung tâm tiếp nhận tín hiệu cảm biến và gửi cảnh báo SMS.'),
('SEC-002', 'Còi hú và đèn chớp cảnh báo', (SELECT id FROM categories WHERE code = 'SEC'), 'Security', (SELECT id FROM users WHERE username = 'staff_guard1'), 'Mặt tiền - Cổng chính', 'active', '2024-05-18', '12 tháng', 'SEC-2024-002', 'Thiết bị phát âm thanh và tín hiệu ánh sáng khi kích hoạt báo động khẩn.')
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    category_id = VALUES(category_id),
    category = VALUES(category),
    assigned_user_id = VALUES(assigned_user_id),
    location = VALUES(location),
    status = VALUES(status),
    purchase_date = VALUES(purchase_date),
    warranty = VALUES(warranty),
    serial = VALUES(serial),
    description = VALUES(description);

-- Seed Data: Maintenances (Nhật ký / lịch bảo trì thiết bị)
INSERT INTO maintenances (maintenance_code, asset_id, technician_id, title, maintenance_type, scheduled_date, completed_date, status, cost, notes) VALUES
('MNT-001', (SELECT id FROM assets WHERE asset_code = 'CAM-001'), (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Kiểm tra camera sảnh chính', 'routine', '2026-11-08', '2026-11-08', 'done', 250000.00, 'Vệ sinh ống kính, kiểm tra góc quay và kết nối NVR ổn định.'),
('MNT-002', (SELECT id FROM assets WHERE asset_code = 'ACC-001'), (SELECT id FROM users WHERE username = 'tech_tranb'), 'Bảo dưỡng đầu đọc thẻ cổng A', 'routine', '2026-11-07', NULL, 'pending', 400000.00, 'Hiệu chỉnh độ nhạy đầu đọc RFID và kiểm tra dây tín hiệu cổng A.'),
('MNT-003', (SELECT id FROM assets WHERE asset_code = 'SEN-042'), (SELECT id FROM users WHERE username = 'tech_lec'), 'Sửa cảm biến khói kho hàng', 'inspection', '2026-11-05', NULL, 'in-progress', 350000.00, 'Kiểm tra buồng quang học cảm biến khói và test tín hiệu về tủ báo động.'),
('MNT-004', (SELECT id FROM assets WHERE asset_code = 'NET-011'), (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Khắc phục lỗi nguồn Switch trung tâm', 'repair', '2026-11-10', NULL, 'in-progress', 1800000.00, 'Kiểm tra module nguồn PoE 24 cổng tại tủ mạng tầng 2.'),
('MNT-005', (SELECT id FROM assets WHERE asset_code = 'CAM-004'), (SELECT id FROM users WHERE username = 'tech_tranb'), 'Thay cảm biến hồng ngoại camera cổng nhập hàng', 'replacement', '2026-11-12', NULL, 'pending', 1200000.00, 'Đặt linh kiện đèn IR thay thế cho camera khu vực kho nhập hàng.'),
('MNT-006', (SELECT id FROM assets WHERE asset_code = 'SEN-044'), (SELECT id FROM users WHERE username = 'tech_lec'), 'Thay pin dự phòng cảm biến mở cửa', 'routine', '2026-11-09', NULL, 'pending', 150000.00, 'Thay pin lithium 3V và kiểm tra tiếp điểm từ tại tủ kỹ thuật tầng 2.')
ON DUPLICATE KEY UPDATE
    asset_id = VALUES(asset_id),
    technician_id = VALUES(technician_id),
    title = VALUES(title),
    maintenance_type = VALUES(maintenance_type),
    scheduled_date = VALUES(scheduled_date),
    completed_date = VALUES(completed_date),
    status = VALUES(status),
    cost = VALUES(cost),
    notes = VALUES(notes);
