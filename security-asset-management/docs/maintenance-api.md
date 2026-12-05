# API Maintenance — lịch và nhật ký bảo trì

Module `com.securityasset.maintenance` dùng bảng `maintenances` hiện có, không thay đổi schema. Cấu hình MySQL, CORS, snake_case và JSON lỗi dùng chung backend Spring Boot.

## Endpoint

Base URL: `http://localhost:5000/api`.

| Phương thức | Đường dẫn | Kết quả |
| --- | --- | --- |
| GET | /maintenances | 200, mảng phiếu bảo trì |
| GET | /maintenances/{id} | 200, chi tiết; ID không tồn tại trả 404 |
| POST | /maintenances | 201, phiếu mới và header Location |

Đây là API khởi tạo module, gồm xem và tạo phiếu. Danh sách sắp xếp scheduled_date giảm dần, sau đó id giảm dần; chưa phân trang.

GET hỗ trợ query parameter tùy chọn `asset_id` (số nguyên dương) và `status` (pending, in-progress, done). Truyền cả hai lọc theo AND. Asset không tồn tại trong bộ lọc trả mảng rỗng; tham số sai trả 400. asset_id để trống được hiểu là không lọc tài sản; status để trống trả 400.

```text
GET /api/maintenances?asset_id=1
GET /api/maintenances?status=pending
GET /api/maintenances?asset_id=1&status=done
```

## Tạo phiếu

```json
{
  "maintenance_code": "MNT-DEMO-001",
  "asset_id": 1,
  "technician_id": 2,
  "title": "Kiểm tra camera sảnh chính",
  "maintenance_type": "inspection",
  "scheduled_date": "2026-12-02",
  "completed_date": null,
  "status": "pending",
  "cost": 250000.00,
  "notes": "Vệ sinh ống kính và kiểm tra kết nối",
  "service_provider": "Đội kỹ thuật nội bộ",
  "result": null
}
```

| Trường | Quy tắc |
| --- | --- |
| maintenance_code | Bắt buộc, không rỗng sau strip, tối đa 50 ký tự, UNIQUE theo collation MySQL |
| asset_id | Bắt buộc, số nguyên dương, tài sản phải tồn tại |
| technician_id | Tùy chọn; khi có phải là người dùng đang hoạt động với role technician |
| title | Bắt buộc, không rỗng sau strip, tối đa 255 ký tự |
| maintenance_type | routine, repair, inspection hoặc replacement; mặc định routine |
| scheduled_date | Bắt buộc, YYYY-MM-DD |
| completed_date | YYYY-MM-DD; có khi và chỉ khi status=done |
| status | pending, in-progress hoặc done; mặc định pending |
| cost | Mặc định 0.00; không âm, tối đa 13 chữ số nguyên và 2 chữ số thập phân, VND |
| notes, result | Tùy chọn, tối đa 16000 ký tự mỗi trường |
| service_provider | Tùy chọn, tối đa 150 ký tự |

Cho phép hoàn thành sớm hơn scheduled_date. Các trường số nguyên không nhận số thập phân. Không gửi các trường chỉ đọc như id, asset_code, asset_name, technician_name, created_at, updated_at.

Response gồm các trường lưu ở trên, bổ sung id, asset_code, asset_name, technician_name, created_at và updated_at (ISO-8601 UTC). Tên kỹ thuật viên lấy qua LEFT JOIN nên có thể NULL khi chưa phân công hoặc tài khoản đã bị xóa; lịch sử phiếu vẫn được giữ.

## Ràng buộc nghiệp vụ và lỗi

- Tạo phiếu **không tự đổi trạng thái tài sản**; trạng thái Asset và trạng thái từng phiếu được quản lý riêng.
- Tài sản có phiếu bảo trì không được DELETE; API tài sản trả 409, giữ nguyên phiếu.
- Sai validation hoặc tham chiếu không hợp lệ: 400.
- Không tìm thấy phiếu theo ID: 404.
- Trùng maintenance_code theo collation MySQL: 409. SQL và stack trace không xuất hiện trong JSON lỗi.
- Nhân viên staff hoặc admin vẫn có thể là người được giao tài sản; quy tắc role technician chỉ áp dụng cho technician_id của phiếu bảo trì.

## Kiểm tra

Từ thư mục security-asset-management:

```powershell
python backend/scripts/verify_api.py
```

Bộ kiểm tra dùng MySQL tạm, tạo phiếu qua HTTP rồi xác nhận DELETE tài sản bị chặn và dữ liệu phiếu còn nguyên; không dùng CSDL đang chạy của dự án.
