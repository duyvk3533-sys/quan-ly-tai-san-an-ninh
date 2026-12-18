-- MySQL 8.0.16+; InnoDB; UTF-8 tieng Viet.
-- Chi khoi tao CSDL moi. Khong chay lai init.sql de nang cap CSDL dang su dung.
-- CSDL cu: ap dung schema 001, danh muc 002 va seed bo sung 003 trong database/migrations.
SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS security_asset_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE security_asset_db;

-- 1. User: nguoi dung va phan quyen.
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('admin', 'technician', 'staff') NOT NULL DEFAULT 'staff',
    department VARCHAR(100) DEFAULT NULL,
    phone VARCHAR(20) DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_users_identity CHECK (
        CHAR_LENGTH(TRIM(username)) > 0 AND CHAR_LENGTH(TRIM(full_name)) > 0
        AND CHAR_LENGTH(TRIM(email)) > 0 AND CHAR_LENGTH(TRIM(password_hash)) > 0
    ),
    CONSTRAINT chk_users_active CHECK (is_active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 2. Category: danh muc va chu ky bao tri goi y.
CREATE TABLE IF NOT EXISTS categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    maintenance_interval_days INT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_categories_identity CHECK (
        CHAR_LENGTH(TRIM(code)) > 0 AND CHAR_LENGTH(TRIM(name)) > 0
    ),
    CONSTRAINT chk_categories_interval CHECK (maintenance_interval_days > 0)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 3. Asset: thong tin quan ly, mua sam va bao hanh thiet bi.
CREATE TABLE IF NOT EXISTS assets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    asset_code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    category_id INT NOT NULL,
    assigned_user_id INT DEFAULT NULL,
    location VARCHAR(255) DEFAULT NULL,
    status ENUM('active', 'maintenance', 'broken') NOT NULL DEFAULT 'active',
    purchase_date DATE DEFAULT NULL,
    warranty VARCHAR(100) DEFAULT NULL,
    serial VARCHAR(100) DEFAULT NULL,
    description TEXT,
    manufacturer VARCHAR(150) DEFAULT NULL,
    model VARCHAR(100) DEFAULT NULL,
    supplier VARCHAR(150) DEFAULT NULL,
    purchase_price DECIMAL(15, 2) DEFAULT NULL,
    warranty_expiry_date DATE DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_assets_status (status),
    INDEX idx_assets_serial (serial),
    CONSTRAINT fk_assets_category_required FOREIGN KEY (category_id) REFERENCES categories(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_assets_user FOREIGN KEY (assigned_user_id) REFERENCES users(id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_assets_identity CHECK (
        CHAR_LENGTH(TRIM(asset_code)) > 0 AND CHAR_LENGTH(TRIM(name)) > 0
    ),
    CONSTRAINT chk_assets_purchase_price CHECK (purchase_price >= 0),
    CONSTRAINT chk_assets_warranty CHECK (warranty_expiry_date >= purchase_date)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 4. Maintenance: lich, nguoi thuc hien, chi phi va ket qua bao tri.
CREATE TABLE IF NOT EXISTS maintenances (
    id INT AUTO_INCREMENT PRIMARY KEY,
    maintenance_code VARCHAR(50) UNIQUE NOT NULL,
    asset_id INT NOT NULL,
    technician_id INT DEFAULT NULL,
    title VARCHAR(255) NOT NULL,
    maintenance_type ENUM('routine', 'repair', 'inspection', 'replacement') NOT NULL DEFAULT 'routine',
    scheduled_date DATE NOT NULL,
    completed_date DATE DEFAULT NULL,
    status ENUM('pending', 'in-progress', 'done') NOT NULL DEFAULT 'pending',
    cost DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
    notes TEXT,
    service_provider VARCHAR(150) DEFAULT NULL,
    result TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_maintenances_status_schedule (status, scheduled_date),
    INDEX idx_maintenances_asset_schedule (asset_id, scheduled_date),
    CONSTRAINT fk_maintenances_asset_history FOREIGN KEY (asset_id) REFERENCES assets(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_maintenances_technician FOREIGN KEY (technician_id) REFERENCES users(id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT chk_maintenances_identity CHECK (
        CHAR_LENGTH(TRIM(maintenance_code)) > 0 AND CHAR_LENGTH(TRIM(title)) > 0
    ),
    CONSTRAINT chk_maintenances_cost CHECK (cost >= 0),
    CONSTRAINT chk_maintenances_completion CHECK (
        (status = 'done' AND completed_date IS NOT NULL)
        OR (status <> 'done' AND completed_date IS NULL)
    )
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Demo only: password SecurityDemo2026!; prices/manufacturers are fictional.
-- Seed Data: Users
INSERT INTO users (username, full_name, email, password_hash, role, department, phone, is_active) VALUES
('admin', 'Quản trị viên Hệ thống', 'admin@security-asset.local', '$2b$12$hnXV18pl3wDJQ4lW2sC2pucAbgu.9Nobjsbjr0Ez77cv6/kvPs2wu', 'admin', 'Phòng An ninh & Hạ tầng', '0901000001', TRUE),
('tech_nguyena', 'Nguyễn Văn A', 'nguyena@security-asset.local', '$2b$12$hnXV18pl3wDJQ4lW2sC2pucAbgu.9Nobjsbjr0Ez77cv6/kvPs2wu', 'technician', 'Đội Kỹ thuật An ninh', '0901000002', TRUE),
('tech_tranb', 'Trần Văn B', 'tranb@security-asset.local', '$2b$12$hnXV18pl3wDJQ4lW2sC2pucAbgu.9Nobjsbjr0Ez77cv6/kvPs2wu', 'technician', 'Đội Kỹ thuật An ninh', '0901000003', TRUE),
('tech_lec', 'Lê Thị C', 'lec@security-asset.local', '$2b$12$hnXV18pl3wDJQ4lW2sC2pucAbgu.9Nobjsbjr0Ez77cv6/kvPs2wu', 'technician', 'Đội Bảo trì Cơ điện', '0901000004', TRUE),
('staff_guard1', 'Phạm Minh D', 'guard1@security-asset.local', '$2b$12$hnXV18pl3wDJQ4lW2sC2pucAbgu.9Nobjsbjr0Ez77cv6/kvPs2wu', 'staff', 'Tổ Bảo vệ Cổng chính', '0901000005', TRUE)
ON DUPLICATE KEY UPDATE
    full_name = VALUES(full_name),
    email = VALUES(email),
    role = VALUES(role),
    department = VALUES(department),
    phone = VALUES(phone),
    is_active = VALUES(is_active);

-- Seed Data: Categories
INSERT INTO categories (code, name, description, maintenance_interval_days) VALUES
('CAM', 'Camera', 'Hệ thống camera giám sát CCTV, IP, PTZ trong nhà và ngoài trời.', 90),
('ACC', 'Access Control', 'Thiết bị kiểm soát ra vào bằng thẻ từ, sinh trắc học và cổng barrier.', 90),
('SEN', 'Sensor', 'Cảm biến phát hiện khói, chuyển động, mở cửa và cảnh báo môi trường.', 30),
('NET', 'Network', 'Thiết bị hạ tầng mạng, Switch PoE, đầu ghi NVR và bộ lưu điện UPS.', 180),
('SEC', 'Security', 'Thiết bị báo động trung tâm, còi hú và đèn cảnh báo an ninh.', 90)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    description = VALUES(description),
    maintenance_interval_days = VALUES(maintenance_interval_days);

-- Extended security catalog; additive and safe to replay.
START TRANSACTION;
INSERT INTO categories (code, name, description, maintenance_interval_days)
SELECT proposed.code, proposed.name, proposed.description, proposed.maintenance_interval_days
FROM (
    SELECT 'REC' AS code, 'Đầu ghi hình' AS name,
           'Đầu ghi DVR/NVR và thiết bị lưu trữ video chuyên dụng cho hệ thống giám sát.' AS description,
           180 AS maintenance_interval_days
    UNION ALL
    SELECT 'UPS', 'Bộ lưu điện',
           'Bộ lưu điện UPS và nguồn dự phòng phục vụ camera, đầu ghi, kiểm soát ra vào.', 90
    UNION ALL
    SELECT 'FIRE', 'Thiết bị báo cháy',
           'Tủ trung tâm, nút nhấn khẩn và thiết bị báo cháy chuyên dụng trong hệ thống an ninh.', 30
) AS proposed
WHERE NOT EXISTS (
    SELECT 1 FROM categories AS existing
    WHERE existing.code = proposed.code OR existing.name = proposed.name
);
COMMIT;

-- Seed Data: Assets (15 thiết bị an ninh)
INSERT INTO assets (asset_code, name, category_id, assigned_user_id, location, status, purchase_date, warranty, serial, description, manufacturer, model, supplier, purchase_price, warranty_expiry_date) VALUES
('CAM-001', 'Camera an ninh sảnh chính', (SELECT id FROM categories WHERE code = 'CAM'), (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Tầng 1 - Sảnh chính', 'active', '2024-04-10', '24 tháng', 'CAM-2024-001', 'Camera giám sát ngoài trời, độ phân giải 4K, hỗ trợ hồng ngoại ban đêm.', 'Demo Manufacturer', 'CAM-DOME-4K', 'Demo Supplier', 4500000.00, DATE_ADD('2024-04-10', INTERVAL 24 MONTH)),
('CAM-002', 'Camera PTZ bãi giữ xe A', (SELECT id FROM categories WHERE code = 'CAM'), (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Khu B - Bãi giữ xe A', 'active', '2024-06-15', '24 tháng', 'CAM-2024-002', 'Camera quay quét 360 độ theo dõi biển số và luồng phương tiện ra vào.', 'Demo Manufacturer', 'CAM-PTZ-360', 'Demo Supplier', 12500000.00, DATE_ADD('2024-06-15', INTERVAL 24 MONTH)),
('CAM-003', 'Camera hành lang tầng 3', (SELECT id FROM categories WHERE code = 'CAM'), (SELECT id FROM users WHERE username = 'tech_tranb'), 'Tầng 3 - Hành lang Đông', 'maintenance', '2023-11-20', '24 tháng', 'CAM-2023-003', 'Camera dome trong nhà, đang kiểm tra lại tín hiệu PoE định kỳ.', 'Demo Manufacturer', 'CAM-DOME-HD', 'Demo Supplier', 2200000.00, DATE_ADD('2023-11-20', INTERVAL 24 MONTH)),
('CAM-004', 'Camera cổng nhập hàng', (SELECT id FROM categories WHERE code = 'CAM'), (SELECT id FROM users WHERE username = 'tech_tranb'), 'Kho hàng - Cổng nhập', 'broken', '2022-05-12', '12 tháng', 'CAM-2022-004', 'Hỏng cảm biến hồng ngoại ban đêm, đang chờ linh kiện thay thế.', 'Demo Manufacturer', 'CAM-IR-OUT', 'Demo Supplier', 2800000.00, DATE_ADD('2022-05-12', INTERVAL 12 MONTH)),
('ACC-001', 'Đầu đọc thẻ từ cổng A', (SELECT id FROM categories WHERE code = 'ACC'), (SELECT id FROM users WHERE username = 'tech_tranb'), 'Cổng A - Lối vào', 'maintenance', '2023-08-15', '12 tháng', 'ACC-2023-007', 'Thiết bị kiểm soát ra vào khu vực chính, cần hiệu chỉnh lại đầu đọc RFID.', 'Demo Manufacturer', 'ACC-RFID', 'Demo Supplier', 1800000.00, DATE_ADD('2023-08-15', INTERVAL 12 MONTH)),
('ACC-002', 'Máy chấm công nhận diện khuôn mặt', (SELECT id FROM categories WHERE code = 'ACC'), (SELECT id FROM users WHERE username = 'staff_guard1'), 'Tầng 1 - Cửa nhân viên', 'active', '2025-02-01', '24 tháng', 'ACC-2025-002', 'Thiết bị kiểm soát truy cập sinh trắc học tích hợp mở cửa tự động.', 'Demo Manufacturer', 'ACC-FACE', 'Demo Supplier', 6500000.00, DATE_ADD('2025-02-01', INTERVAL 24 MONTH)),
('ACC-003', 'Cổng xoay Barrier lối vào chính', (SELECT id FROM categories WHERE code = 'ACC'), (SELECT id FROM users WHERE username = 'staff_guard1'), 'Cổng chính - Bảo vệ', 'active', '2024-09-10', '36 tháng', 'ACC-2024-019', 'Cổng kiểm soát người ra vào bằng thẻ từ và mã QR.', 'Demo Manufacturer', 'ACC-BARRIER', 'Demo Supplier', 18500000.00, DATE_ADD('2024-09-10', INTERVAL 36 MONTH)),
('SEN-042', 'Cảm biến khói kho hàng', (SELECT id FROM categories WHERE code = 'SEN'), (SELECT id FROM users WHERE username = 'tech_lec'), 'Kho hàng - Phòng 2', 'active', '2025-01-18', '36 tháng', 'SEN-2025-042', 'Hệ thống cảnh báo khói và nhiệt độ kết nối trung tâm báo cháy.', 'Demo Manufacturer', 'SEN-SMOKE', 'Demo Supplier', 650000.00, DATE_ADD('2025-01-18', INTERVAL 36 MONTH)),
('SEN-043', 'Cảm biến chuyển động phòng server', (SELECT id FROM categories WHERE code = 'SEN'), (SELECT id FROM users WHERE username = 'tech_lec'), 'Tầng 2 - Phòng Server', 'active', '2024-12-05', '24 tháng', 'SEN-2024-043', 'Cảm biến hồng ngoại PIR phát hiện xâm nhập ngoài giờ làm việc.', 'Demo Manufacturer', 'SEN-PIR', 'Demo Supplier', 450000.00, DATE_ADD('2024-12-05', INTERVAL 24 MONTH)),
('SEN-044', 'Cảm biến mở cửa tủ thiết bị', (SELECT id FROM categories WHERE code = 'SEN'), (SELECT id FROM users WHERE username = 'tech_lec'), 'Tầng 2 - Tủ kỹ thuật', 'maintenance', '2023-07-22', '12 tháng', 'SEN-2023-044', 'Cảnh báo mở cửa trái phép, đang thay pin dự phòng.', 'Demo Manufacturer', 'SEN-DOOR', 'Demo Supplier', 250000.00, DATE_ADD('2023-07-22', INTERVAL 12 MONTH)),
('NET-011', 'Switch trung tâm', (SELECT id FROM categories WHERE code = 'NET'), (SELECT id FROM users WHERE username = 'admin'), 'Tủ mạng tầng 2', 'broken', '2022-11-02', '6 tháng', 'NET-2022-011', 'Thiết bị chia mạng PoE 24 cổng cấp nguồn cho hệ thống camera đang lỗi nguồn.', 'Demo Manufacturer', 'NET-POE-24', 'Demo Supplier', 8500000.00, DATE_ADD('2022-11-02', INTERVAL 6 MONTH)),
('NET-012', 'Đầu ghi hình NVR 32 kênh', (SELECT id FROM categories WHERE code = 'NET'), (SELECT id FROM users WHERE username = 'admin'), 'Phòng điều khiển trung tâm', 'active', '2024-08-14', '36 tháng', 'NET-2024-012', 'Lưu trữ dữ liệu video giám sát tập trung chuẩn RAID 5.', 'Demo Manufacturer', 'NET-NVR-32', 'Demo Supplier', 14500000.00, DATE_ADD('2024-08-14', INTERVAL 36 MONTH)),
('NET-013', 'Bộ lưu điện UPS Rack 3kVA', (SELECT id FROM categories WHERE code = 'NET'), (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Tầng 2 - Phòng Server', 'active', '2025-03-01', '24 tháng', 'NET-2025-013', 'Cung cấp nguồn dự phòng cho hệ thống an ninh và đầu ghi khi mất điện.', 'Demo Manufacturer', 'NET-UPS-3K', 'Demo Supplier', 16500000.00, DATE_ADD('2025-03-01', INTERVAL 24 MONTH)),
('SEC-001', 'Tủ trung tâm báo động GSM', (SELECT id FROM categories WHERE code = 'SEC'), (SELECT id FROM users WHERE username = 'staff_guard1'), 'Phòng trực bảo vệ', 'active', '2024-03-25', '24 tháng', 'SEC-2024-001', 'Bộ điều khiển trung tâm tiếp nhận tín hiệu cảm biến và gửi cảnh báo SMS.', 'Demo Manufacturer', 'SEC-GSM', 'Demo Supplier', 3500000.00, DATE_ADD('2024-03-25', INTERVAL 24 MONTH)),
('SEC-002', 'Còi hú và đèn chớp cảnh báo', (SELECT id FROM categories WHERE code = 'SEC'), (SELECT id FROM users WHERE username = 'staff_guard1'), 'Mặt tiền - Cổng chính', 'active', '2024-05-18', '12 tháng', 'SEC-2024-002', 'Thiết bị phát âm thanh và tín hiệu ánh sáng khi kích hoạt báo động khẩn.', 'Demo Manufacturer', 'SEC-ALARM', 'Demo Supplier', 750000.00, DATE_ADD('2024-05-18', INTERVAL 12 MONTH))
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    category_id = VALUES(category_id),
    assigned_user_id = VALUES(assigned_user_id),
    location = VALUES(location),
    status = VALUES(status),
    purchase_date = VALUES(purchase_date),
    warranty = VALUES(warranty),
    serial = VALUES(serial),
    description = VALUES(description),
    manufacturer = VALUES(manufacturer),
    model = VALUES(model),
    supplier = VALUES(supplier),
    purchase_price = VALUES(purchase_price),
    warranty_expiry_date = VALUES(warranty_expiry_date);

-- Seed Data: Maintenances (Nhật ký / lịch bảo trì thiết bị)
INSERT INTO maintenances (maintenance_code, asset_id, technician_id, title, maintenance_type, scheduled_date, completed_date, status, cost, notes, service_provider, result) VALUES
('MNT-001', (SELECT id FROM assets WHERE asset_code = 'CAM-001'), (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Kiểm tra camera sảnh chính', 'routine', '2026-11-08', '2026-11-08', 'done', 250000.00, 'Vệ sinh ống kính, kiểm tra góc quay và kết nối NVR ổn định.', 'Internal technical team', 'Completed; equipment checked and operational.'),
('MNT-002', (SELECT id FROM assets WHERE asset_code = 'ACC-001'), (SELECT id FROM users WHERE username = 'tech_tranb'), 'Bảo dưỡng đầu đọc thẻ cổng A', 'routine', '2026-11-07', NULL, 'pending', 400000.00, 'Hiệu chỉnh độ nhạy đầu đọc RFID và kiểm tra dây tín hiệu cổng A.', 'Internal technical team', NULL),
('MNT-003', (SELECT id FROM assets WHERE asset_code = 'SEN-042'), (SELECT id FROM users WHERE username = 'tech_lec'), 'Sửa cảm biến khói kho hàng', 'inspection', '2026-11-05', NULL, 'in-progress', 350000.00, 'Kiểm tra buồng quang học cảm biến khói và test tín hiệu về tủ báo động.', 'Internal technical team', NULL),
('MNT-004', (SELECT id FROM assets WHERE asset_code = 'NET-011'), (SELECT id FROM users WHERE username = 'tech_nguyena'), 'Khắc phục lỗi nguồn Switch trung tâm', 'repair', '2026-11-10', NULL, 'in-progress', 1800000.00, 'Kiểm tra module nguồn PoE 24 cổng tại tủ mạng tầng 2.', 'Internal technical team', NULL),
('MNT-005', (SELECT id FROM assets WHERE asset_code = 'CAM-004'), (SELECT id FROM users WHERE username = 'tech_tranb'), 'Thay cảm biến hồng ngoại camera cổng nhập hàng', 'replacement', '2026-11-12', NULL, 'pending', 1200000.00, 'Đặt linh kiện đèn IR thay thế cho camera khu vực kho nhập hàng.', 'Internal technical team', NULL),
('MNT-006', (SELECT id FROM assets WHERE asset_code = 'SEN-044'), (SELECT id FROM users WHERE username = 'tech_lec'), 'Thay pin dự phòng cảm biến mở cửa', 'routine', '2026-11-09', NULL, 'pending', 150000.00, 'Thay pin lithium 3V và kiểm tra tiếp điểm từ tại tủ kỹ thuật tầng 2.', 'Internal technical team', NULL)
ON DUPLICATE KEY UPDATE
    asset_id = VALUES(asset_id),
    technician_id = VALUES(technician_id),
    title = VALUES(title),
    maintenance_type = VALUES(maintenance_type),
    scheduled_date = VALUES(scheduled_date),
    completed_date = VALUES(completed_date),
    status = VALUES(status),
    cost = VALUES(cost),
    notes = VALUES(notes),
    service_provider = VALUES(service_provider),
    result = VALUES(result);

-- Extended demo seed: 50 assets / 11 categories / 20 maintenances in a clean database.
-- Additive only: preserve existing records and resolve references by stable business codes.
-- Demo specifications and prices are fictional; apply migration 003 to an existing volume.
START TRANSACTION;

INSERT INTO categories (code, name, description, maintenance_interval_days)
SELECT proposed.code, proposed.name, proposed.description, proposed.maintenance_interval_days
FROM (
    SELECT 'SRV' AS code, 'Máy chủ' AS name, 'Máy chủ ứng dụng, lưu trữ video, sao lưu và phân tích sự kiện phục vụ hệ thống an ninh.' AS description, 90 AS maintenance_interval_days
    UNION ALL
    SELECT 'COM', 'Truyền tin', 'Bộ đàm, trạm liên lạc và thiết bị truyền cảnh báo IP/GSM phục vụ điều phối an ninh.', 90
    UNION ALL
    SELECT 'SPC', 'Chuyên dụng', 'Thiết bị kiểm tra an ninh chuyên dụng như máy dò kim loại và máy soi hành lý.', 90
) AS proposed
WHERE NOT EXISTS (
    SELECT 1 FROM categories AS existing
    WHERE existing.code = proposed.code OR existing.name = proposed.name
);

INSERT INTO assets (asset_code, name, category_id, assigned_user_id, location, status,
                    purchase_date, warranty, serial, description, manufacturer, model,
                    supplier, purchase_price, warranty_expiry_date)
SELECT proposed.asset_code, proposed.name, c.id, u.id, proposed.location, proposed.status,
       proposed.purchase_date, CONCAT(proposed.warranty_months, ' tháng'),
       CONCAT('DEMO-', REPLACE(proposed.asset_code, '-', '')), proposed.description,
       'Demo Manufacturer', proposed.model, 'Demo Supplier', proposed.purchase_price,
       DATE_ADD(proposed.purchase_date, INTERVAL proposed.warranty_months MONTH)
FROM (
    SELECT 'CAM-005' AS asset_code, 'Camera dome phòng họp A' AS name, 'CAM' AS category_code, 'tech_nguyena' AS username, 'Tầng 2 - Phòng họp A' AS location, 'active' AS status, '2025-04-10' AS purchase_date, 24 AS warranty_months, 'CAM-DOME-2K' AS model, 2300000 AS purchase_price, 'Giám sát cửa phòng họp, hỗ trợ hồng ngoại và ghi hình qua NVR.' AS description
    UNION ALL
    SELECT 'CAM-006', 'Camera hành lang tầng 4', 'CAM', 'tech_tranb', 'Tầng 4 - Hành lang Tây', 'active', '2025-04-10', 24, 'CAM-DOME-2K', 2300000, 'Giám sát hành lang và lối thoát hiểm tầng 4.'
    UNION ALL
    SELECT 'CAM-007', 'Camera PTZ sân sau', 'CAM', 'tech_nguyena', 'Khu C - Sân sau', 'maintenance', '2024-10-12', 24, 'CAM-PTZ-OUT', 11800000, 'Đang bảo dưỡng cơ cấu quay và kiểm tra lớp bảo vệ ngoài trời.'
    UNION ALL
    SELECT 'CAM-008', 'Camera nhận diện biển số cổng B', 'CAM', 'tech_tranb', 'Cổng B - Làn xe vào', 'active', '2025-06-20', 36, 'CAM-LPR', 15400000, 'Ghi hình biển số và cung cấp hình ảnh cho phòng trực bảo vệ.'
    UNION ALL
    SELECT 'ACC-004', 'Khóa điện từ cửa phòng server', 'ACC', 'tech_tranb', 'Tầng 2 - Cửa phòng server', 'active', '2025-02-18', 24, 'ACC-MAGLOCK', 1600000, 'Kiểm soát mở cửa theo phân quyền, kết nối nút thoát khẩn cấp.'
    UNION ALL
    SELECT 'ACC-005', 'Đầu đọc vân tay kho linh kiện', 'ACC', 'tech_tranb', 'Kho hàng - Phòng linh kiện', 'maintenance', '2024-06-11', 24, 'ACC-FINGER', 3800000, 'Đang vệ sinh đầu đọc sinh trắc học và kiểm tra dữ liệu truy cập.'
    UNION ALL
    SELECT 'ACC-006', 'Cổng barrier bãi xe B', 'ACC', 'staff_guard1', 'Khu B - Bãi xe B', 'active', '2025-03-08', 36, 'ACC-BOOM', 22400000, 'Điều khiển luồng xe ra vào, tích hợp đầu đọc thẻ và cảm biến an toàn.'
    UNION ALL
    SELECT 'SEN-045', 'Cảm biến nhiệt độ phòng máy chủ', 'SEN', 'tech_lec', 'Tầng 2 - Phòng server', 'active', '2025-01-22', 24, 'SEN-TEMP', 850000, 'Theo dõi nhiệt độ tủ rack và cảnh báo khi vượt ngưỡng vận hành.'
    UNION ALL
    SELECT 'SEN-046', 'Cảm biến rò nước phòng UPS', 'SEN', 'tech_lec', 'Tầng 2 - Phòng nguồn', 'active', '2025-01-22', 24, 'SEN-WATER', 980000, 'Phát hiện rò nước gần hệ thống nguồn và truyền cảnh báo về trung tâm.'
    UNION ALL
    SELECT 'SEN-047', 'Cảm biến rung cửa kho', 'SEN', 'tech_lec', 'Kho hàng - Cửa cuốn', 'broken', '2023-09-10', 24, 'SEN-VIBRATION', 620000, 'Mất tín hiệu giám sát rung, đang chờ thay module kết nối.'
    UNION ALL
    SELECT 'SEN-048', 'Cảm biến hồng ngoại hàng rào', 'SEN', 'tech_nguyena', 'Hàng rào phía Bắc', 'active', '2025-05-12', 24, 'SEN-BEAM', 1450000, 'Phát hiện xâm nhập tại hàng rào bằng cặp tia hồng ngoại.'
    UNION ALL
    SELECT 'NET-014', 'Switch PoE khu nhà B', 'NET', 'tech_nguyena', 'Khu B - Tủ mạng tầng 1', 'active', '2025-03-15', 36, 'NET-POE-16', 5900000, 'Cấp mạng và nguồn cho camera, đầu đọc thẻ của khu nhà B.'
    UNION ALL
    SELECT 'NET-015', 'Tường lửa mạng giám sát', 'NET', 'tech_tranb', 'Tầng 2 - Tủ mạng trung tâm', 'active', '2025-02-12', 36, 'NET-FIREWALL', 12800000, 'Phân vùng mạng an ninh và kiểm soát truy cập vào hệ thống giám sát.'
    UNION ALL
    SELECT 'NET-016', 'Bộ chuyển đổi quang cổng phụ', 'NET', 'tech_nguyena', 'Cổng phụ - Hộp kỹ thuật', 'maintenance', '2024-08-22', 24, 'NET-FIBER', 1800000, 'Đang đo suy hao đường truyền và vệ sinh đầu nối quang.'
    UNION ALL
    SELECT 'SEC-003', 'Bàn phím điều khiển báo động', 'SEC', 'staff_guard1', 'Phòng trực bảo vệ - Bàn trực', 'active', '2025-05-06', 24, 'SEC-KEYPAD', 1750000, 'Điều khiển các vùng cảnh báo và xác nhận sự kiện an ninh.'
    UNION ALL
    SELECT 'SEC-004', 'Nút báo động khẩn phòng giao dịch', 'SEC', 'staff_guard1', 'Tầng 1 - Quầy giao dịch', 'active', '2025-05-06', 24, 'SEC-PANIC', 420000, 'Kích hoạt cảnh báo khẩn về phòng trực khi xảy ra sự cố.'
    UNION ALL
    SELECT 'REC-001', 'Đầu ghi NVR khu nhà A', 'REC', 'tech_nguyena', 'Phòng điều khiển - Rack A', 'active', '2025-04-02', 36, 'REC-NVR-16', 7400000, 'Lưu trữ video từ 16 camera khu nhà A, hỗ trợ kiểm tra tình trạng ổ cứng.'
    UNION ALL
    SELECT 'REC-002', 'Đầu ghi NVR kho trung tâm', 'REC', 'tech_tranb', 'Kho hàng - Tủ giám sát', 'maintenance', '2024-04-18', 36, 'REC-NVR-32', 13600000, 'Đang kiểm tra ổ cứng và cấu hình lưu giữ dữ liệu giám sát kho.'
    UNION ALL
    SELECT 'REC-003', 'Đầu ghi DVR cổng phụ', 'REC', 'tech_tranb', 'Cổng phụ - Phòng bảo vệ', 'broken', '2023-04-14', 24, 'REC-DVR-8', 3400000, 'Không nhận đủ kênh hình, chờ kiểm tra bo mạch đầu vào.'
    UNION ALL
    SELECT 'UPS-001', 'UPS rack phòng điều khiển', 'UPS', 'tech_lec', 'Phòng điều khiển - Rack nguồn', 'active', '2025-02-26', 24, 'UPS-RACK-2K', 12400000, 'Duy trì nguồn cho đầu ghi và switch giám sát khi điện lưới gián đoạn.'
    UNION ALL
    SELECT 'UPS-002', 'UPS dự phòng máy chủ giám sát', 'UPS', 'tech_lec', 'Tầng 2 - Phòng server', 'maintenance', '2024-01-15', 24, 'UPS-ONLINE-6K', 32800000, 'Đang thay bộ ắc quy và thử thời gian lưu điện theo tải thực tế.'
    UNION ALL
    SELECT 'UPS-003', 'UPS phòng trực cổng B', 'UPS', 'tech_lec', 'Cổng B - Phòng trực', 'active', '2025-07-08', 24, 'UPS-LINE-1K', 2850000, 'Cấp nguồn dự phòng cho bàn điều khiển và thiết bị truyền tin.'
    UNION ALL
    SELECT 'FIRE-001', 'Tủ trung tâm báo cháy khu A', 'FIRE', 'tech_lec', 'Khu A - Sảnh tầng 1', 'active', '2025-01-10', 36, 'FIRE-PANEL-8', 18500000, 'Tiếp nhận tín hiệu đầu báo và quản lý các vùng báo cháy khu A.'
    UNION ALL
    SELECT 'FIRE-002', 'Nút nhấn báo cháy tầng 3', 'FIRE', 'tech_lec', 'Tầng 3 - Cầu thang thoát hiểm', 'active', '2025-01-10', 24, 'FIRE-MCP', 550000, 'Cho phép phát tín hiệu báo cháy thủ công tại lối thoát hiểm.'
    UNION ALL
    SELECT 'FIRE-003', 'Chuông đèn báo cháy kho hàng', 'FIRE', 'tech_lec', 'Kho hàng - Hành lang chính', 'active', '2025-01-10', 24, 'FIRE-SOUNDER', 780000, 'Phát âm thanh và ánh sáng cảnh báo cho khu vực kho hàng.'
    UNION ALL
    SELECT 'SRV-001', 'Máy chủ quản lý tài sản an ninh', 'SRV', 'tech_nguyena', 'Tầng 2 - Rack máy chủ A', 'active', '2025-06-12', 36, 'SRV-ASSET', 68000000, 'Vận hành ứng dụng quản lý tài sản và dịch vụ tích hợp nội bộ.'
    UNION ALL
    SELECT 'SRV-002', 'Máy chủ lưu trữ video giám sát', 'SRV', 'tech_tranb', 'Tầng 2 - Rack máy chủ B', 'maintenance', '2024-08-14', 36, 'SRV-VIDEO', 92000000, 'Đang kiểm tra mảng lưu trữ và thay ổ đĩa cho hệ thống video.'
    UNION ALL
    SELECT 'SRV-003', 'Máy chủ sao lưu dữ liệu', 'SRV', 'tech_nguyena', 'Tầng 2 - Rack dự phòng', 'active', '2025-06-12', 36, 'SRV-BACKUP', 74500000, 'Lưu giữ bản sao dữ liệu cấu hình, tài sản và lịch sử bảo trì.'
    UNION ALL
    SELECT 'SRV-004', 'Máy chủ phân tích sự kiện', 'SRV', 'tech_tranb', 'Tầng 2 - Rack máy chủ C', 'broken', '2023-05-18', 36, 'SRV-EVENT', 83500000, 'Lỗi bộ nhớ khiến dịch vụ phân tích sự kiện giám sát bị gián đoạn.'
    UNION ALL
    SELECT 'COM-001', 'Bộ đàm cầm tay tổ bảo vệ', 'COM', 'staff_guard1', 'Phòng trực bảo vệ - Tủ bộ đàm', 'active', '2025-03-21', 24, 'COM-HANDHELD', 2400000, 'Liên lạc nghiệp vụ giữa các chốt bảo vệ và phòng trực.'
    UNION ALL
    SELECT 'COM-002', 'Trạm bộ đàm trung tâm', 'COM', 'tech_tranb', 'Phòng trực bảo vệ - Bàn điều phối', 'active', '2025-03-21', 24, 'COM-BASE', 14600000, 'Điều phối liên lạc nội bộ giữa các khu vực trong ca trực.'
    UNION ALL
    SELECT 'COM-003', 'Bộ truyền tin cảnh báo IP GSM', 'COM', 'tech_nguyena', 'Phòng điều khiển - Tủ cảnh báo', 'maintenance', '2024-11-06', 24, 'COM-IP-GSM', 4850000, 'Đang kiểm tra kênh dự phòng GSM và kết nối truyền cảnh báo IP.'
    UNION ALL
    SELECT 'SPC-001', 'Máy dò kim loại cầm tay', 'SPC', 'staff_guard1', 'Cổng chính - Tủ kiểm soát', 'active', '2025-04-09', 24, 'SPC-METAL-H', 1250000, 'Phục vụ kiểm tra an ninh người ra vào tại khu vực kiểm soát.'
    UNION ALL
    SELECT 'SPC-002', 'Cổng dò kim loại lối vào', 'SPC', 'tech_lec', 'Tầng 1 - Sảnh kiểm tra an ninh', 'maintenance', '2024-03-12', 36, 'SPC-METAL-G', 42500000, 'Đang hiệu chuẩn độ nhạy phát hiện và kiểm tra các vùng cảnh báo.'
    UNION ALL
    SELECT 'SPC-003', 'Máy soi hành lý khu tiếp khách', 'SPC', 'tech_tranb', 'Tầng 1 - Khu tiếp khách', 'active', '2025-07-16', 36, 'SPC-XRAY', 285000000, 'Kiểm tra hành lý theo quy trình kiểm soát an ninh của đơn vị.'
) AS proposed
JOIN categories AS c ON c.code = proposed.category_code
LEFT JOIN users AS u ON u.username = proposed.username
WHERE NOT EXISTS (SELECT 1 FROM assets AS existing WHERE existing.asset_code = proposed.asset_code);

INSERT INTO maintenances (maintenance_code, asset_id, technician_id, title, maintenance_type,
                          scheduled_date, completed_date, status, cost, notes, service_provider, result)
SELECT proposed.maintenance_code, a.id, u.id, proposed.title, proposed.maintenance_type,
       proposed.scheduled_date, proposed.completed_date, proposed.status, proposed.cost,
       proposed.notes, 'Internal technical team',
       CASE WHEN proposed.status = 'done' THEN 'Completed; equipment checked and operational.' ELSE NULL END
FROM (
    SELECT 'MNT-007' AS maintenance_code, 'SRV-001' AS asset_code, 'Máy chủ quản lý tài sản an ninh' AS asset_name, 'tech_nguyena' AS username, 'Kiểm tra dịch vụ máy chủ quản lý tài sản' AS title, 'routine' AS maintenance_type, '2026-12-18' AS scheduled_date, NULL AS completed_date, 'pending' AS status, 650000 AS cost, 'Kiểm tra tài nguyên CPU, bộ nhớ và kết nối dịch vụ.' AS notes
    UNION ALL
    SELECT 'MNT-008', 'SRV-002', 'Máy chủ lưu trữ video giám sát', 'tech_tranb', 'Thay ổ đĩa máy chủ lưu trữ video', 'replacement', '2026-12-10', NULL, 'in-progress', 4800000, 'Thay ổ đĩa lỗi và theo dõi quá trình đồng bộ mảng lưu trữ.'
    UNION ALL
    SELECT 'MNT-009', 'SRV-003', 'Máy chủ sao lưu dữ liệu', 'tech_nguyena', 'Thử khôi phục dữ liệu máy chủ sao lưu', 'inspection', '2026-12-05', '2026-12-05', 'done', 450000, 'Đã thử phục hồi dữ liệu mẫu trên môi trường kiểm tra riêng.'
    UNION ALL
    SELECT 'MNT-010', 'COM-001', 'Bộ đàm cầm tay tổ bảo vệ', 'tech_tranb', 'Kiểm tra pin và âm thanh bộ đàm', 'routine', '2026-12-19', NULL, 'pending', 120000, 'Đo dung lượng pin và kiểm tra liên lạc giữa các chốt.'
    UNION ALL
    SELECT 'MNT-011', 'COM-002', 'Trạm bộ đàm trung tâm', 'tech_tranb', 'Đo tín hiệu trạm bộ đàm trung tâm', 'inspection', '2026-12-04', '2026-12-04', 'done', 350000, 'Kiểm tra cáp anten, vùng phủ và chất lượng thoại nội bộ.'
    UNION ALL
    SELECT 'MNT-012', 'SPC-001', 'Máy dò kim loại cầm tay', 'tech_lec', 'Kiểm tra máy dò kim loại cầm tay', 'inspection', '2026-12-03', '2026-12-03', 'done', 180000, 'Đối chiếu phản hồi cảnh báo bằng vật thử theo quy trình đơn vị.'
    UNION ALL
    SELECT 'MNT-013', 'SPC-002', 'Cổng dò kim loại lối vào', 'tech_lec', 'Hiệu chuẩn cổng dò kim loại', 'repair', '2026-12-11', NULL, 'in-progress', 1250000, 'Hiệu chỉnh độ nhạy và kiểm tra cảnh báo từng vùng phát hiện.'
    UNION ALL
    SELECT 'MNT-014', 'REC-001', 'Đầu ghi NVR khu nhà A', 'tech_nguyena', 'Bảo dưỡng đầu ghi NVR khu nhà A', 'routine', '2026-12-21', NULL, 'pending', 320000, 'Vệ sinh thiết bị và kiểm tra tính liên tục của dữ liệu video.'
    UNION ALL
    SELECT 'MNT-015', 'UPS-002', 'UPS dự phòng máy chủ giám sát', 'tech_lec', 'Thay ắc quy UPS máy chủ giám sát', 'replacement', '2026-12-09', NULL, 'in-progress', 5600000, 'Thay bộ ắc quy và kiểm tra nguồn dự phòng dưới tải thử.'
    UNION ALL
    SELECT 'MNT-016', 'FIRE-001', 'Tủ trung tâm báo cháy khu A', 'tech_lec', 'Kiểm tra tủ trung tâm báo cháy khu A', 'inspection', '2026-12-02', '2026-12-02', 'done', 550000, 'Kiểm tra kết nối đầu báo và xác nhận tín hiệu cảnh báo tại tủ.'
    UNION ALL
    SELECT 'MNT-017', 'CAM-005', 'Camera dome phòng họp A', 'tech_nguyena', 'Vệ sinh camera phòng họp A', 'routine', '2026-12-01', '2026-12-01', 'done', 150000, 'Vệ sinh ống kính và kiểm tra góc quan sát trong phòng họp.'
    UNION ALL
    SELECT 'MNT-018', 'ACC-004', 'Khóa điện từ cửa phòng server', 'tech_tranb', 'Kiểm tra khóa điện từ phòng server', 'routine', '2026-12-22', NULL, 'pending', 220000, 'Kiểm tra lực giữ khóa và nút mở cửa thoát khẩn cấp.'
    UNION ALL
    SELECT 'MNT-019', 'SEN-045', 'Cảm biến nhiệt độ phòng máy chủ', 'tech_lec', 'Đối chiếu cảm biến nhiệt phòng máy chủ', 'inspection', '2026-12-06', '2026-12-06', 'done', 160000, 'Đối chiếu giá trị đo và thử tín hiệu cảnh báo nhiệt độ.'
    UNION ALL
    SELECT 'MNT-020', 'SEC-003', 'Bàn phím điều khiển báo động', 'tech_tranb', 'Kiểm tra bàn phím điều khiển báo động', 'routine', '2026-12-23', NULL, 'pending', 180000, 'Kiểm tra nhập mã điều khiển và nhận tín hiệu từ các vùng cảnh báo.'
) AS proposed
JOIN assets AS a ON a.asset_code = proposed.asset_code AND a.name = proposed.asset_name
LEFT JOIN users AS u ON u.username = proposed.username AND u.role = 'technician' AND u.is_active = TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM maintenances AS existing WHERE existing.maintenance_code = proposed.maintenance_code
);

COMMIT;
