# Quy trình quản lý nhánh Git & GitHub (Team Workflow)

Tài liệu thống nhất quy tắc làm việc với Git cho nhóm phát triển dự án **Quản lý Tài sản và Thiết bị An ninh**.

---

## 1. Cấu trúc nhánh chính

| Nhánh | Mục đích | Quy tắc |
| --- | --- | --- |
| `main` | Phiên bản ổn định, sẵn sàng demo / phát hành | Không push trực tiếp code chưa kiểm tra; chỉ merge từ `develop` (hoặc `hotfix/*`) qua Pull Request |
| `develop` | Nhánh tích hợp chính của nhóm trong quá trình phát triển | Mọi nhánh tính năng mới tách ra từ `develop` và tạo PR merge lại vào `develop` |

## 2. Quy ước đặt tên nhánh làm việc

- `feature/<ten-tinh-nang>`: phát triển chức năng mới (ví dụ: `feature/asset-crud-api`, `feature/maintenance-page`)
- `fix/<mo-ta-loi>`: sửa lỗi phát sinh (ví dụ: `fix/cors-backend`, `fix/mysql-charset`)
- `docs/<noi-dung>`: cập nhật tài liệu, sơ đồ (ví dụ: `docs/architecture-diagram`)
- `chore/<noi-dung>`: cấu hình Docker, CI, dependency (ví dụ: `chore/docker-sync`)

## 3. Quy trình làm việc chuẩn cho thành viên

```bash
# 1. Cập nhật nhánh develop mới nhất
git checkout develop
git pull origin develop

# 2. Tạo nhánh làm việc mới
git checkout -b feature/ten-chuc-nang

# 3. Code & kiểm tra chạy thử local, sau đó commit
git status
git add <các-file-thay-đổi>
git commit -m "feat(scope): mo ta ngan gon thay doi"

# 4. Đẩy nhánh lên GitHub và tạo Pull Request vào develop
git push -u origin feature/ten-chuc-nang
```

## 4. Quy ước Commit Message (Conventional Commits)

- `feat(...)`: thêm tính năng mới
- `fix(...)`: sửa lỗi
- `docs(...)`: cập nhật tài liệu / sơ đồ
- `chore(...)`: cấu hình môi trường, Docker, build
- `refactor(...)`: tái cấu trúc code không đổi hành vi
