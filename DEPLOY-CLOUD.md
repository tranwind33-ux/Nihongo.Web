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

## Bước 3 — Đồng bộ dữ liệu người dùng tập trung bằng Supabase PostgreSQL (Miễn phí, không mất khi Render ngủ)

Project Supabase đã được tạo sẵn: **`nihongo-studio`** (Project Ref: `hoahdtqxprreylookpoa`, khu vực Singapore `ap-southeast-1`, đã tạo đầy đủ 8 bảng người dùng & bật RLS).

1. Vào Supabase Dashboard: [https://supabase.com/dashboard/project/hoahdtqxprreylookpoa](https://supabase.com/dashboard/project/hoahdtqxprreylookpoa).
2. Bấm nút **Connect** trên thanh trên cùng → chọn tab **Session Pooler** (cổng `5432`, hỗ trợ IPv4 cho cả Render Free và Windows) → sao chép chuỗi `postgresql://postgres.hoahdtqxprreylookpoa:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres` (nếu quên mật khẩu DB, vào **Settings → Database → Reset database password**).
3. **Trên Render.com**: vào Service `nihongo-studio` → **Environment** → thêm (hoặc điền) 3 biến:
   - `NIHONGO_POSTGRES_CONNECTION` = *(dán chuỗi Session Pooler vừa sao chép)*
   - `NIHONGO_ADMIN_USERNAME` = *(tên tài khoản quản trị riêng của bạn, ví dụ `admin`)*
   - `NIHONGO_ADMIN_PASSWORD` = *(mật khẩu mạnh ≥ 8 ký tự — server sẽ tự tạo sẵn tài khoản Admin ngay khi khởi động để không ai có thể đăng ký chiếm trước)*
   → bấm **Save Changes** để Render tự khởi động lại.
4. **Trên máy tính local (nếu muốn máy tính dùng chung DB với bản Cloud)**:
   - Đặt biến môi trường PowerShell hoặc User Env Variable:
     ```powershell
     [Environment]::SetEnvironmentVariable("NIHONGO_POSTGRES_CONNECTION", "postgresql://postgres.hoahdtqxprreylookpoa:<MAT_KHAU>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres", "User")
     ```
   - *(Không commit mật khẩu DB thật vào `appsettings.json` hoặc Git.)*
5. **Tài khoản Quản trị viên duy nhất**:
   - Chỉ tài khoản có tên đăng nhập trùng `NIHONGO_ADMIN_USERNAME` (mặc định là **`admin`**) mới có quyền Quản trị viên.
   - Mọi tài khoản đăng ký khác (kể cả người đầu tiên) luôn có vai trò `user` (học viên).

---

## Bước 4 — Giữ Render & Supabase luôn thức 24/7 (Miễn phí, chống ngủ & chống Pause)

Gói miễn phí của **Render** ngủ sau 15 phút (cold start 40–60 giây) và **Supabase** tạm dừng sau 7 ngày không có truy vấn. Bạn chỉ cần tạo 1 lịch ping miễn phí:

1. Vào [https://cron-job.org](https://cron-job.org) (hoặc [https://uptimerobot.com](https://uptimerobot.com)) → tạo 1 monitor/cron mới:
   - **URL**: `https://<ten-app>.onrender.com/api/health?db=1`
   - **Tần suất**: mỗi **10 phút** (hoặc **14 phút**)
2. Endpoint `/api/health?db=1` đã được tối ưu chạy 1 truy vấn `SELECT 1` siêu nhẹ lên Supabase (tối đa 1 lần / 4 phút nhờ bộ đệm), đồng thời trả về mã **503** nếu mất kết nối DB để hệ thống cảnh báo qua email ngay.

---

## Bước 5 — Cập nhật sau này

- **Tự động cập nhật**: Mỗi khi bạn sửa code trên máy, chỉ cần chạy `git add . ; git commit -m "update" ; git push` — Render sẽ tự build và cập nhật bản web mới.
- **Kiểm tra backend đang kết nối**: Mở `https://<ten-app>.onrender.com/api/health?db=1` — trường `"backend"` sẽ hiển thị **`"Supabase PostgreSQL"`** và `"databaseConnected": true`.
