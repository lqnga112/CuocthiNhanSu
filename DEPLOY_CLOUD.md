# Hướng dẫn Deploy Sản phẩm Thật Lên Cloud Cố định (Vòng Chung kết Top 8)

Kiến trúc Cloud khuyến nghị (Miễn phí / Ổn định cao, HTTPS đầy đủ để BGK quét QR & trải nghiệm trực tiếp trên điện thoại):
- **Cơ sở dữ liệu PostgreSQL Bitemporal:** **Neon.tech** hoặc **Supabase** (Hỗ trợ sẵn `pgcrypto` & `btree_gist`).
- **Backend FastAPI + Gemini 3.8 Flash:** **Render.com** (hoặc **Railway.app** / **VPS Docker**).
- **Frontend Next.js 15:** **Vercel.com**.

---

## Bước 1: Khởi tạo PostgreSQL Cloud (Neon.tech — 2 phút)
1. Tạo project mới trên `https://neon.tech` (PostgreSQL 16) và copy chuỗi kết nối `DATABASE_URL` (`postgresql://user:pass@...neon.tech/neondb?sslmode=require`).
2. Mở **SQL Editor** trên Neon (hoặc chạy bằng `psql` từ máy bạn):
   - Chạy file `database/schema.sql`
   - Chạy file `database/seed.sql` *(nếu muốn có sẵn 18 hồ sơ mẫu ban đầu của GTS Việt Nam, hoặc chỉ tạo 1 tài khoản Giám đốc đầu tiên)*.

---

## Bước 2: Deploy Backend FastAPI lên Render / Railway (2 phút)
1. Đẩy thư mục `talentflow-ai` lên GitHub cá nhân (Private repo).
2. Trên **Render.com** -> **New +** -> **Blueprint** (tự nhận diện `render.yaml`) hoặc **Web Service** trỏ vào thư mục gốc `backend` (Runtime: `Docker`).
3. Điền các biến môi trường (`Environment Variables`):
   - `DATABASE_URL`: Chuỗi kết nối Neon ở Bước 1
   - `DEMO_MODE`: `false`
   - `GEMINI_API_KEY`: Key lấy từ Google AI Studio (`https://aistudio.google.com/apikey`)
   - `GEMINI_MODEL`: `gemini-3.8-flash`
   - `GEMINI_FALLBACK_MODEL`: `gemini-flash-latest`
   - `SMTP_USER`: Địa chỉ Gmail gửi thư (VD: `hr.gts.system@gmail.com`)
   - `SMTP_PASSWORD`: Mật khẩu ứng dụng Gmail 16 ký tự (*Google Account -> Security -> 2-Step Verification -> App passwords*)
   - `FRONTEND_URL`: Link Vercel của bạn ở Bước 3 (VD: `https://talentflow-gts.vercel.app`)
   - `ALLOWED_ORIGINS`: `https://talentflow-gts.vercel.app`
   - `APP_ENV`: `production`; `JWT_SECRET`: chuỗi ngẫu nhiên tối thiểu 32 ký tự (Blueprint tự sinh)
   - `AUTH_COOKIE_SECURE`: `true`; `AUTH_COOKIE_SAMESITE`: `none` khi frontend và API ở hai domain
   - `PUBLIC_REGISTRATION_ENABLED`: `false`
4. Kiểm tra `https://<ten-api>.onrender.com/health` trả về `{"status": "ok", "production_mode": true, "ai_model": "gemini-3.8-flash"}`.

---

## Bước 3: Deploy Frontend Next.js 15 lên Vercel (1 phút)
1. Trên **Vercel.com** -> **Add New Project** -> chọn repo GitHub -> đặt **Root Directory** là `frontend`.
2. Thêm 2 biến môi trường:
   - `NEXT_PUBLIC_API_URL`: `https://<ten-api>.onrender.com` (không có dấu `/` ở cuối)
   - `NEXT_PUBLIC_DEMO_MODE`: `false`
   - `NEXT_PUBLIC_PUBLIC_REGISTRATION_ENABLED`: `false`
3. Bấm **Deploy** -> Sau khi có domain `https://...vercel.app`, quay lại Render cập nhật đúng `FRONTEND_URL` để link Magic Link gửi qua email trỏ thẳng về domain thật!
