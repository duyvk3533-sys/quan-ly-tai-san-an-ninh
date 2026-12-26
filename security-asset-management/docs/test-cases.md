# Bộ Test Cases & Báo cáo Regression Test

Tài liệu đặc tả bộ kiểm thử cho hệ thống **Quản lý Tài sản và Thiết bị An ninh** sau cập nhật PR #3, bao gồm:
- **Regression Test** luồng vòng đời tài sản (tạo → sinh QR → quét → sửa → lọc → đổi mã → xóa) và tích hợp CORS/Frontend.
- **Test Cases chi tiết** cho 4 nhóm chức năng: **Lọc tài sản**, **Sinh / In mã QR**, **Quét mã QR** và **Phiếu bảo trì**.

---

## 1. Môi trường & Cách chạy tự động

- **Stack kiểm thử:** Docker Compose (`security_asset_db` MySQL 8.0, `security_asset_backend` Spring Boot trên `:5000`, `security_asset_frontend` Vite/React trên `:5173`).
- **Dữ liệu nền (`database/init.sql`):** 5 danh mục (`CAM`, `ACC`, `SEN`, `NET`, `SEC`), 15 tài sản mẫu, 6 phiếu bảo trì, 5 người dùng.
- **Script tự động:** `tests/regression/regression_test.ps1` (kèm `tests/regression/DecodeQrBatch.java` giải mã PNG QR thật bằng thư viện `ZXing` trích xuất từ `app.jar`).

Chạy từ thư mục `security-asset-management/`:

```powershell
powershell -ExecutionPolicy Bypass -File tests\regression\regression_test.ps1
```

Script dùng tiền tố riêng `RT-<token>` cho toàn bộ dữ liệu thử nghiệm và tự động dọn sạch khi kết thúc (kể cả khi gặp lỗi), sau đó kiểm tra lại số lượng bản ghi gốc (`REG-06`).

---

## 2. Tổng hợp kết quả Regression Test gần nhất

- **Thời điểm chạy:** `06/12/2026` (lượt `RT-8A9377`, backend `http://localhost:5000`, frontend `http://localhost:5173`)
- **Kết quả tự động:** **50/50 PASS, 0 FAIL** (`EXIT=0`)
- **Giải mã QR thực tế (ZXing):** **20/20 ảnh PNG** giải mã khớp 100% `asset_code` gốc (15 tài sản nền + 2 truy vấn theo mã + 1 tài sản mới + 1 tài sản đổi mã + 1 mã tiếng Việt/ký tự đặc biệt).
- **Toàn vẹn dữ liệu sau chạy:** `15 → 15` tài sản, `6 → 6` phiếu bảo trì.

---

## 3. Bộ Test Cases chi tiết

### A. Lọc tài sản (`FLT`)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `FLT-01` | Lấy toàn bộ tài sản, không lọc | `GET /api/assets` | HTTP `200`, số lượng bản ghi khớp `COUNT(*)` trong MySQL (`15`) | **PASS** |
| `FLT-02` | Lọc theo từng danh mục | `GET /api/assets?category_id={id}` cho cả 5 danh mục | HTTP `200`, chỉ trả về tài sản thuộc đúng `category_id` | **PASS** |
| `FLT-03` | Lọc theo từng trạng thái | `GET /api/assets?status=active\|maintenance\|broken` | HTTP `200`, trả đúng tập tài sản (`active=10`, `maintenance=3`, `broken=2`) | **PASS** |
| `FLT-04` | Lọc kết hợp danh mục + trạng thái (`AND`) | `GET /api/assets?category_id={id}&status={st}` (15 tổ hợp) | HTTP `200`, mọi bản ghi thỏa đồng thời cả 2 điều kiện | **PASS** |
| `FLT-05` | Lọc danh mục không tồn tại | `GET /api/assets?category_id=2147483647` | HTTP `200`, mảng rỗng `[]` | **PASS** |
| `FLT-06` | `category_id` để rỗng | `GET /api/assets?category_id=` | HTTP `200`, hiểu là không lọc, trả đủ 15 tài sản | **PASS** |
| `FLT-07` | `category_id` không hợp lệ | `category_id` = `0`, `-1`, `abc`, `1.5`, `2147483648` | HTTP `400`, JSON lỗi chuẩn (không lộ stack trace) | **PASS** |
| `FLT-08` | `status` không hợp lệ | `status` = `xyz`, `ACTIVE`, `all`, `""` | HTTP `400`, JSON lỗi chuẩn | **PASS** |
| `FLT-09` | Thứ tự sắp xếp ổn định | Gọi `GET /api/assets` 2 lần liên tiếp | Sắp xếp `created_at DESC, id DESC`, thứ tự giống nhau giữa các lần gọi | **PASS** |
| `FLT-10` | Đồng bộ bộ lọc sau khi `PUT` đổi danh mục/trạng thái | `PUT /api/assets/{id}` đổi từ `CAM/active` → `SEN/broken`, gọi lại bộ lọc mới & cũ | Xuất hiện trong `SEN/broken`, biến mất khỏi `CAM/active` | **PASS** |

---

### B. Sinh & In mã QR (`QR`)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `QR-01` | Metadata QR trên mọi tài sản | `GET /api/assets` | Mọi bản ghi có `qr_data == asset_code` và `qr_code_url == /api/assets/{id}/qr` | **PASS** |
| `QR-02` | Sinh ảnh PNG QR theo ID | `GET /api/assets/{id}/qr` (15 tài sản) | HTTP `200`, `Content-Type: image/png`, chữ ký PNG hợp lệ, kích thước `320x320` | **PASS** |
| `QR-03` | Giải mã ảnh QR toàn bộ tài sản | Dùng `ZXing` giải mã 15 ảnh PNG từ `QR-02` | Chuỗi giải mã trùng khớp tuyệt đối với `asset_code` lưu trong MySQL | **PASS** |
| `QR-04` | Sinh ảnh QR theo `assetCode` (path & query) | `GET /api/qr/cam-001` và `GET /api/qr?assetCode=cam-001` | HTTP `200`, `image/png`, không phân biệt hoa/thường, giải mã ra `CAM-001` | **PASS** |
| `QR-05` | QR cho mã tiếng Việt & ký tự đặc biệt | Tạo tài sản có mã `RT-.../ĐẶC ?#%+`, gọi `GET /api/qr?assetCode=...` | HTTP `200`, giải mã ra đúng chuỗi gốc tiếng Việt & ký tự đặc biệt | **PASS** |
| `QR-06` | Header phục vụ tải/in tem QR | `GET /api/assets/1/qr` | `Cache-Control: no-store`, `Content-Disposition: inline; filename="asset-1-qr.png"` | **PASS** |
| `QR-07` | Lỗi sinh QR trả JSON dù gửi `Accept: image/png` | Mã không tồn tại (`404`), ID không tồn tại (`404`), ID `0`/`abc` (`400`), thiếu/rỗng/quá 50 ký tự (`400`) | Đúng mã `404`/`400`, `Content-Type: application/json`, cấu trúc lỗi chuẩn | **PASS** |
| `QR-08` | Tự động gắn QR khi tạo tài sản mới | `POST /api/assets` (không gửi `qr_data`) → tải ảnh từ `qr_code_url` | HTTP `201`, tự sinh `qr_data`/`qr_code_url`, ảnh PNG giải mã đúng mã mới | **PASS** |
| `QR-09` | Đổi `asset_code` cập nhật nội dung QR | `PUT /api/assets/{id}` đổi mã mới → tải lại `GET /api/assets/{id}/qr` | URL ảnh giữ nguyên, ảnh mới giải mã ra mã mới; quét mã cũ trả `404` | **PASS** |
| `QR-10` | Xóa tài sản vô hiệu hóa QR | `DELETE /api/assets/{id}` → gọi lại `GET /api/assets/{id}/qr` và `/api/scan/{code}` | Cả hai trả HTTP `404` | **PASS** |
| `QR-11` | *(Thủ công)* Tải, in & quét tem QR bằng điện thoại | Mở `http://localhost:5000/api/assets/1/qr` trên trình duyệt → Lưu/In (`Ctrl+P`) → dùng camera điện thoại/Zalo quét | Ảnh QR sắc nét, viền trắng (quiet zone) rõ, điện thoại đọc đúng `CAM-001` | Thủ công |
| `QR-12` | CORS ảnh QR cho frontend | `GET /api/assets/1/qr` với header `Origin: http://localhost:5173` | HTTP `200`, trả `Access-Control-Allow-Origin: http://localhost:5173` | **PASS** |
| `QR-13` | Từ chối trường QR chỉ đọc khi ghi | Gửi `qr_data` trong `POST /api/assets` hoặc `qr_code_url` trong `PUT /api/assets/{id}` | HTTP `400` (chặn giả mạo trường chỉ đọc) | **PASS** |

---

### C. Quét mã QR (`SCN`)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `SCN-01` | Tra cứu theo path `/api/scan/{code}` | `GET /api/scan/CAM-001` | HTTP `200`, đúng `id`, `qr_data = CAM-001`, tên danh mục `Camera` | **PASS** |
| `SCN-02` | Alias `/scan/{code}` | `GET /scan/CAM-001` | HTTP `200`, kết quả giống `/api/scan/CAM-001` | **PASS** |
| `SCN-03` | Tra cứu qua query, cắt khoảng trắng & không phân biệt hoa/thường | `GET /api/scan?assetCode=%20%20cam-001%20%20` | HTTP `200`, trả về mã chuẩn `CAM-001` | **PASS** |
| `SCN-04` | Quét mã không tồn tại / rỗng / quá 50 ký tự | `/api/scan/KHONG-TON-TAI`, `/api/scan`, `/api/scan?assetCode=%20`, `/api/scan/<51 ký tự>` | Lần lượt trả `404`, `400`, `400`, `400` kèm JSON lỗi chuẩn | **PASS** |
| `SCN-05` | Quét mã của tài sản vừa tạo | `POST /api/assets` → `GET /api/scan/{code}` | HTTP `200`, trả đúng ID tài sản vừa tạo | **PASS** |
| `SCN-06` | Quét phản ánh dữ liệu mới nhất sau `PUT` | `PUT /api/assets/{id}` đổi danh mục/trạng thái/tên → `GET /api/scan/{code}` | HTTP `200`, trả đúng danh mục, trạng thái, tên mới | **PASS** |

---

### D. Phiếu bảo trì (`MNT`)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `MNT-01` | Lấy danh sách phiếu bảo trì | `GET /api/maintenances` | HTTP `200`, đủ 6 phiếu nền, có đủ `asset_code`, `asset_name`, `technician_name` | **PASS** |
| `MNT-02` | Thứ tự sắp xếp phiếu bảo trì | `GET /api/maintenances` | Sắp xếp `scheduled_date DESC, id DESC` | **PASS** |
| `MNT-03` | Lọc phiếu theo trạng thái | `GET /api/maintenances?status=pending\|in-progress\|done` | HTTP `200` (`pending=3`, `in-progress=2`, `done=1`) | **PASS** |
| `MNT-04` | Lọc theo `asset_id`, kết hợp `status`, `asset_id` không tồn tại/rỗng | `?asset_id={id}`, `?asset_id={id}&status=done`, `?asset_id=2147483647`, `?asset_id=` | Đúng tập phiếu tương ứng; ID không tồn tại trả `[]`; rỗng trả đủ danh sách | **PASS** |
| `MNT-05` | Tham số lọc phiếu không hợp lệ | `asset_id` = `0`/`-1`/`abc`/`1.5`; `status` = `active`/`DONE`/`""` | HTTP `400`, JSON lỗi chuẩn | **PASS** |
| `MNT-06` | Xem chi tiết phiếu bảo trì | `GET /api/maintenances/{id}`, ID không tồn tại, ID `0`/`abc` | Hợp lệ `200`, không tồn tại `404`, ID sai `400` | **PASS** |
| `MNT-07` | Tạo phiếu với trường tối thiểu | `POST /api/maintenances` chỉ gửi `maintenance_code`, `asset_id`, `title`, `scheduled_date` | HTTP `201`, header `Location`, mặc định `status=pending`, `maintenance_type=routine`, `cost=0`, `technician_id=null` | **PASS** |
| `MNT-08` | Tạo phiếu đầy đủ có kỹ thuật viên | `POST /api/maintenances` kèm `technician_id`, `maintenance_type=repair`, `status=in-progress`, `cost=250000.5` | HTTP `201`, response trả kèm `technician_name` và đúng `cost` | **PASS** |
| `MNT-09` | Quy tắc ngày hoàn thành (`completed_date`) | `done` thiếu `completed_date` (`400`); `done` có `completed_date` (`201`); `pending` có `completed_date` (`400`) | Kiểm tra ràng buộc nhất quán chính xác cả 3 trường hợp | **PASS** |
| `MNT-10` | Kiểm tra vai trò kỹ thuật viên (`technician_id`) | Gửi ID của `staff`, `admin` hoặc ID không tồn tại | HTTP `400` (chỉ nhận `role='technician'` đang `is_active=TRUE`) | **PASS** |
| `MNT-11` | Tài sản không tồn tại khi tạo phiếu | `POST /api/maintenances` với `asset_id=2147483647` | HTTP `400` | **PASS** |
| `MNT-12` | Trùng `maintenance_code` | Tạo lại cùng mã với chữ thường hoặc kèm khoảng trắng đầu/cuối | HTTP `409 Conflict` | **PASS** |
| `MNT-13` | Validation dữ liệu phiếu | Tiêu đề rỗng, `maintenance_type` sai, `status` sai, `cost` âm/3 số lẻ, ngày `2026-02-30`, thiếu ngày, trường lạ | Tất cả trả HTTP `400` | **PASS** |
| `MNT-14` | Lịch sử bảo trì theo tài sản | Sau khi tạo 3 phiếu mới → `GET /api/maintenances?asset_id={id}` | Trả đủ 3 phiếu đúng thứ tự `scheduled_date DESC, id DESC` | **PASS** |
| `MNT-15` | Tạo phiếu không tự đổi trạng thái tài sản | Tạo phiếu `in-progress`/`pending` cho tài sản `active` → `GET /api/assets/{id}` | Trạng thái tài sản vẫn là `active` | **PASS** |
| `MNT-16` | Chặn xóa tài sản đã có phiếu bảo trì | `DELETE /api/assets/{id}` (tài sản mới tạo phiếu & `CAM-001`) | HTTP `409 Conflict`, phiếu bảo trì vẫn tồn tại (`200`) | **PASS** |

---

### E. Regression vòng đời tài sản & Tích hợp (`REG`)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `REG-01` | Tạo tài sản mới (`POST /api/assets`) | Gửi payload hợp lệ | HTTP `201`, header `Location`, trả đủ trường snake_case & tên danh mục | **PASS** |
| `REG-02` | Cập nhật toàn bộ (`PUT /api/assets/{id}`) | Đổi danh mục, trạng thái, vị trí, bỏ qua trường tùy chọn `purchase_price` | HTTP `200`, cập nhật trường mới và ghi `null` cho trường tùy chọn bỏ qua | **PASS** |
| `REG-03` | `PUT` bị từ chối không làm hỏng dữ liệu | Gửi `category_id` không tồn tại (`400`), trùng `CAM-001` (`409`), `purchase_price=-1` (`400`), ID không tồn tại (`404`) | Trả đúng mã lỗi; `GET` lại vẫn giữ nguyên dữ liệu trước đó | **PASS** |
| `REG-04` | Xóa tài sản chưa có lịch sử bảo trì | `DELETE /api/assets/{id}` → `GET /api/assets/{id}`; thử `DELETE` ID không tồn tại | Xóa trả `204` (body rỗng), `GET` lại trả `404`, xóa ID không tồn tại trả `404` | **PASS** |
| `REG-05` | Frontend sẵn sàng & CORS chính xác | `GET http://localhost:5173`; `GET /api/assets` với `Origin: http://localhost:5173` và `Origin: http://untrusted.invalid` | Frontend `200`; `localhost:5173` có `Access-Control-Allow-Origin`; origin lạ bị chặn | **PASS** |
| `REG-06` | Dữ liệu gốc nguyên vẹn sau toàn bộ lượt chạy | Đếm lại `assets` & `maintenances` trong MySQL, quét lại `CAM-001` | Số lượng giữ nguyên (`15` tài sản, `6` phiếu), `CAM-001` không bị thay đổi | **PASS** |

---

### F. Kiểm thử thủ công trên giao diện Web (`UI`)

| Mã TC | Trang | Thao tác | Trạng thái hiện tại trong mã nguồn |
| --- | --- | --- | --- |
| `UI-01` | Tổng quan (`/`) | Mở `http://localhost:5173` | **Đã nối API thật** (`GET /api/assets`): hiển thị đủ 15 tài sản từ MySQL và thẻ thống kê đúng (`10` hoạt động, `3` bảo trì, `2` hỏng). |
| `UI-02` | Quản lý tài sản (`/assets`) | Tìm kiếm, lọc trạng thái, thêm/sửa/xóa trên giao diện | **Chưa nối API** (hiện dùng state mẫu 4 thiết bị cục bộ trong `AssetsPage.jsx`). |
| `UI-03` | Quét QR (`/scan`) & Nhật ký bảo trì (`/maintenance`) | Tải ảnh/chụp ảnh quét QR, xem danh sách bảo trì | **Chưa nối API** (hiện giả lập cục bộ trong `ScannerPage.jsx` và `MaintenancePage.jsx`). |

---

### G. Xác thực JWT & Phân quyền RBAC (`AUTH` — Tuần 7)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `AUTH-01` | Chưa đăng nhập bị chặn `401` | Gọi `GET /api/assets`, `/api/maintenances`, `/api/reports/overview` không gửi token | Tất cả trả `401 Unauthorized` (JSON `ApiError`) | **PASS** |
| `AUTH-02` | Đăng nhập sai thông tin | `POST /api/auth/login` với mật khẩu sai hoặc username không tồn tại | HTTP `401 Unauthorized` | **PASS** |
| `AUTH-03` | Đăng nhập thành công 3 vai trò | `POST /api/auth/login` với `admin`, `tech_nguyena`, `staff_guard1` | HTTP `200`, trả `token`, `token_type=Bearer`, đúng `user.role` | **PASS** |
| `AUTH-04` | Kiểm tra phiên `/api/auth/me` & token giả | `GET /api/auth/me` với token thật và token giả mạo | Token thật trả `200` đúng user; token giả trả `401` | **PASS** |
| `AUTH-05` | Phân quyền `staff` | Dùng token `staff_guard1` gọi `GET /api/assets`, `/api/scan/CAM-001` (`200`), và bị chặn trên `/api/maintenances`, `/api/reports/**`, `POST` tài sản/danh mục | Xem tài sản & quét QR `200`; bảo trì, báo cáo & mọi thao tác ghi trả `403` | **PASS** |
| `AUTH-06` | Phân quyền `technician` | Dùng token `tech_nguyena` gọi `GET /api/reports/overview` (`200`), `POST`/`PUT` bảo trì (`201`/`200`), `GET /api/reports/export/assets` (`403`), `POST /api/assets` (`403`), `DELETE` bảo trì (`403`) | Đúng ma trận quyền thực tế; `admin` xóa lại trả `204` | **PASS** |

---

### H. Xuất báo cáo CSV (`EXP` — Tuần 7)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `EXP-01` | Xuất CSV tài sản (đầy đủ & có lọc) | `GET /api/reports/export/assets` và `?category_id=1&status=active` | HTTP `200`, `text/csv`, có UTF-8 BOM (`EF BB BF`), đúng header tiếng Việt & số dòng | **PASS** |
| `EXP-02` | Xuất CSV phiếu bảo trì | `GET /api/reports/export/maintenances` | HTTP `200`, `text/csv`, có UTF-8 BOM, đúng header tiếng Việt & số dòng | **PASS** |
| `EXP-03` | Xuất CSV qua query `?token=...` | Gọi `/api/reports/export/assets?token=<staffToken>` và gọi không token | Có token trả `200 text/csv`; thiếu token trả `401` | **PASS** |

---

### I. Báo cáo nâng cao & Quản lý người dùng (`RPT`, `USR` — Tuần 8)

| Mã TC | Tên kiểm thử | Đầu vào / Thao tác | Kết quả mong đợi | Trạng thái |
| --- | --- | --- | --- | --- |
| `RPT-01` | Cảnh báo thiết bị sắp hết bảo hành | `GET /api/reports/expiring-warranties?days=30\|90`, `days=10` (`400`), token `staff` (`403`) | Trả đúng danh sách thiết bị theo số ngày; sai tham số `400`; `staff` bị `403` | **PASS** |
| `RPT-02` | Thống kê tổng chi phí bảo trì | `GET /api/reports/maintenance-costs`, token `staff` (`403`) | HTTP `200`, có `total_cost`, `currency=VND`, `by_status`; `staff` bị `403` | **PASS** |
| `USR-01` | Phân quyền API quản lý người dùng | `GET /api/users` với token `admin`, `technician`, `staff` | `admin` nhận `200`; `technician` và `staff` bị `403` | **PASS** |
| `USR-02` | Tạo, khóa/mở khóa tài khoản & chặn đăng nhập khi khóa | `POST /api/users` → đăng nhập `200` → `PUT /lock` → đăng nhập `401` → `PUT /unlock` → đăng nhập `200` | Luồng quản lý & khóa tài khoản hoạt động chính xác 100% | **PASS** |
