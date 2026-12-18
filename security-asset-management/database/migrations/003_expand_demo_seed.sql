-- Run after migrations 001 and 002, or after the current init.sql. Safe to replay.
SET NAMES utf8mb4;
USE security_asset_db;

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
