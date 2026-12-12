# Kiểm thử End-to-End bằng trình duyệt

Runner `frontend/scripts/verify_e2e.py` tạo MySQL 8.0 tạm, chạy Spring Boot và Vite trên các cổng loopback ngẫu nhiên, rồi chạy Chromium bằng Playwright. Luồng chính đi qua giao diện React → Vite proxy → API → MySQL thật. Runner không sử dụng CSDL/volume của dự án và tự dừng các tiến trình, xóa container thử khi kết thúc.

## Chuẩn bị

Cần Docker Desktop đang chạy, Java 21, Maven, Node.js và Python 3. Từ thư mục `security-asset-management`:

```powershell
cd frontend
npm.cmd ci
npx.cmd playwright install chromium
cd ..
$env:JAVA_HOME = 'C:\Program Files\Java\jdk-21'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
python frontend/scripts/verify_e2e.py
```

Thay JAVA_HOME theo vị trí JDK 21 trên máy. Khi JAR backend đã được build đúng phiên bản hiện tại, có thể dùng:

```powershell
python frontend/scripts/verify_e2e.py --skip-build
```

Runner tự đặt URL API và CORS theo cổng thử, ghi đè cấu hình Vite liên quan để tránh gọi nhầm API local. Không cần chạy Docker Compose của dự án trước. Không chạy Playwright trực tiếp với URL CSDL hoặc backend của nhóm.

## Phạm vi đã tự động hóa

| Ca | Nội dung |
| --- | --- |
| 1 | Dashboard hiển thị tổng và trạng thái khớp API tài sản thật |
| 2 | Tạo/sửa/xóa danh mục qua UI, trùng mã bị chặn, tải lại vẫn đúng |
| 3 | Tạo tài sản qua UI, kiểm tra ngày bảo hành, mã trùng và dữ liệu sau tải lại |
| 4 | Sửa tài sản giữ trường tùy chọn và assigned_user_id đang có |
| 5 | Lọc danh mục/trạng thái qua API với điều kiện AND, trường hợp rỗng và tìm kiếm |
| 6 | Đọc ảnh QR thật với tên file bất kỳ, mã Unicode/ký tự đặc biệt, đổi mã và xóa tài sản |
| 7 | Ảnh trắng tên CAM-001.png bị từ chối, không suy ra mã từ tên file |
| 8 | Tạo phiếu bảo trì, ngày hoàn tất, chi phí, chi tiết, lọc AND và dữ liệu sau tải lại |
| 9 | Xóa tài sản có phiếu hoặc danh mục có tài sản trả 409, lịch sử vẫn còn |
| 10 | Mô phỏng lỗi API 503 để kiểm tra báo lỗi và nút thử lại; sau thử lại dùng dữ liệu thật |
| 11 | Camera giả lập phát khung hình chứa QR do backend sinh; giải mã và dừng media track |
| 12 | Dashboard trên CSDL thử thực sự không có tài sản hiển thị 0, không chèn dữ liệu mẫu |

Ca 12 chạy ở pha riêng sau khi runner xóa maintenances/assets trong chính container tạm của nó. Không thêm API xóa lịch sử bảo trì chỉ để dọn fixture. Ca 10 là tình huống lỗi có chủ đích duy nhất dùng route intercept; các luồng dữ liệu còn lại dùng API thật.

## Kết quả và giới hạn

Lượt kiểm tra ngày 12/12/2026: **12/12 ca đạt** — 11 ca tích hợp chính và 1 ca CSDL rỗng; runner kết thúc exit code 0 và đã xóa container tạm. Đây là kiểm tra trên mã nguồn làm việc tại thời điểm chạy, chưa phải xác nhận review/merge của nhóm.

- Báo cáo JSON: `frontend/test-results/e2e/main.json` và `empty.json`.
- Ảnh giao diện hoạt động: `assets-healthy.png`, `maintenance-healthy.png` trong cùng thư mục.
- Khi thất bại, Playwright lưu ảnh/trace dưới thư mục pha; runner lưu log backend/proxy đã che mật khẩu thử để chẩn đoán. Thư mục kết quả không commit vào Git.
- Camera trong ca 11 là stream giả lập từ ảnh QR thật, chưa kiểm tra camera vật lý, quyền thiết bị hoặc chất lượng ảnh trong điều kiện thực tế.
- Dữ liệu lịch sử tra cứu chỉ lưu trong phiên giao diện. Bộ E2E không xác nhận đăng nhập/phân quyền hoặc cập nhật/xóa phiếu bảo trì ngoài hợp đồng hiện tại.
