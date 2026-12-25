# Hướng Dẫn Deploy Nihongo Studio Lên Cloud Miễn Phí (Render.com)

Dự án `Nihongo_Web` đã được đóng gói sẵn theo kiến trúc **1 container duy nhất (ASP.NET Core 11 + React SPA + SQLite 22.6 MB + toàn bộ dữ liệu Minna / N3 / 646 mẫu ngữ pháp)**, nên bạn **không cần thuê SQL Server riêng** và có thể chạy miễn phí trên **Render.com** (hoặc **Railway / Koyeb / Fly.io**).

---

## Bước 1 — Đẩy mã nguồn `Nihongo_Web` lên GitHub (~1 phút)

1. Vào [https://github.com/new](https://github.com/new) → tạo một repository mới tên `nihongo-studio` (chọn **Public** hoặc **Private** đều được, **không** tích thêm README).
2. Mở PowerShell tại thư mục `D:\01_DuAn_LapTrinh\Nihongo_App\Nihongo_Web` và chạy lần lượt các lệnh sau (thay `<TEN_GITHUB>` bằng tên tài khoản GitHub của bạn):

```powershell
cd D:\01_DuAn_LapTrinh\Nihongo_App\Nihongo_Web
git init
git add .
git commit -m "Initial deploy-ready Nihongo Studio"
git branch -M main
git remote add origin https://github.com/<TEN_GITHUB>/nihongo-studio.git
git push -u origin main
```

> File `.gitignore` đã tự động loại bỏ `bin/`, `obj/`, `node_modules/` và 668 MB ảnh scan sách gốc, nên tổng dung lượng đẩy lên GitHub chỉ khoảng **~26 MB** (đầy đủ 7.811 từ vựng, 2.383 Kanji, 646 mẫu ngữ pháp, 50 bài Minna, 24 chương N3 và 140 câu tập dịch N3).

---

## Bước 2 — Deploy tự động lên Render.com (Miễn phí, có HTTPS)

1. Truy cập [https://dashboard.render.com](https://dashboard.render.com) và đăng nhập bằng **GitHub**.
2. Bấm nút **New +** (góc trên phải) → chọn **Blueprint** (khuyên dùng, tự đọc file `render.yaml`) **hoặc** chọn **Web Service**:
   - Chọn repository `nihongo-studio` vừa đẩy lên.
   - Nếu chọn **Blueprint**: bấm **Apply** — Render tự cấu hình toàn bộ (`Dockerfile`, gói `Free`, health check `/api/health`, biến môi trường `NIHONGO_SQLSERVER_CONNECTION=off`).
   - Nếu chọn **Web Service**: đặt Runtime = **Docker**, Instance Type = **Free**, thêm các biến môi trường:
     - `NIHONGO_SQLSERVER_CONNECTION` = `off`
     - `NIHONGO_DATA_ROOT` = `/app/data`
     - `NIHONGO_USERDATA_DIR` = `/app/userdata`
3. Chờ Render build Docker lần đầu (~3–5 phút). Khi hiện trạng thái **Live**, bạn sẽ có ngay đường link HTTPS dạng:
   `https://nihongo-studio.onrender.com`

---

## Bước 3 — Cập nhật sau này & Lưu tiến độ học

- **Tự động cập nhật**: Mỗi khi bạn sửa code trên máy, chỉ cần chạy `git add . ; git commit -m "update" ; git push` — Render sẽ tự build và cập nhật bản web mới.
- **Lưu tiến độ học trên gói Free**:
  - Gói **Render Free** dùng ổ đĩa tạm (sẽ reset file trên server mỗi lần redeploy hoặc ngủ sau 15 phút không dùng), nhưng ứng dụng **đã tự lưu song song vào `localStorage` của trình duyệt** và có sẵn nút **Cài đặt (⚙) → Xuất / Nhập file sao lưu JSON** để bạn đồng bộ tiến độ giữa máy tính & điện thoại chỉ với 1 bấm!
  - Nếu sau này muốn lưu tiến độ vĩnh viễn trên server, bạn chỉ cần gắn thêm **Persistent Disk** mount vào `/app/userdata` (hoặc cấp biến `NIHONGO_SQLSERVER_CONNECTION` trỏ tới Azure SQL Database).
