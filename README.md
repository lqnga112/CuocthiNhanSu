# 🌟 TalentFlow AI — Enterprise HR Lifecycle & Legal Compliance Platform
> **AI Buildathon 2026 — Top 8 Finalist (Chung kết Toàn quốc)**
> Đối tác doanh nghiệp: **GTS Việt Nam**

---

## 📌 Giới thiệu dự án
**TalentFlow AI** là nền tảng quản trị vòng đời nhân sự toàn diện chuẩn doanh nghiệp, tích hợp trí tuệ nhân tạo (Google Gemini 3.8 Flash) và động cơ thẩm định pháp lý tự động theo **Bộ luật Lao động 2019**:
- 📝 **Tạo và ký số hợp đồng điện tử**: Hỗ trợ ký trên Canvas HTML5, xác thực mật khẩu kép và niêm phong băm bảo mật SHA-256.
- ⚖️ **Legal Engine & AI Copilot**: Thẩm định tức thì Điều 20, 25, 27 BLLĐ; cảnh báo rủi ro pháp lý & tự động đề xuất hợp đồng mới khi hết hạn thử việc.
- 📧 **Onboarding thông minh**: Tự sinh link bảo mật, gửi email chào đón thật qua Gmail SMTP/Resend, nhân viên tự tải CCCD/ảnh và nộp hồ sơ trực tuyến.
- 📄 **Xuất hợp đồng A4 & Word (.docx chuẩn OpenXML)**: Hỗ trợ in trực tiếp hoặc tải file Word tương thích 100% Microsoft Word không lỗi.
- 🛡️ **Bảo mật & Phân quyền RBAC**: Băm mật khẩu bcrypt, JWT trong HttpOnly cookie, lưu log kiểm toán bất biến (Immutable Audit Log), che giấu thông tin nhạy cảm (PII Masking).

---

## 🚀 Hướng dẫn cài đặt nhanh (Local)

### 1. Database (PostgreSQL 16)
1. Tạo database tên `talentflow_ai`.
2. Chạy lần lượt các file SQL:
   - `database/schema.sql` (15 bảng chuẩn bitemporal, audit log, trigger PII)
   - `database/seed.sql` (18 hồ sơ nhân sự mẫu)
   - `database/migration_v5_production.sql` (Cập nhật schema V5 chữ ký số, avatar onboarding, token version và tài khoản mật khẩu tạm thời)
   - `database/migration_v6_legal_watchdog.sql`
   - `database/migration_v7_workflows_and_legal_history.sql`
   - `database/migration_v8_salary_authority.sql` (chuyển đề xuất lương đang chờ HR về Giám đốc; chạy một lần khi nâng cấp)
   - `database/migration_v9_candidate_offers.sql` (hồ sơ đề xuất ứng viên trước khi gửi liên kết tiếp nhận)

Luồng tiếp nhận: Trưởng phòng tạo đề xuất ứng viên và mức lương → Giám đốc duyệt → hệ thống phát hành liên kết và gửi email → ứng viên nộp hồ sơ → HR chọn phòng ban, ứng viên và tiếp nhận. Hợp đồng thử việc lấy mức lương từ đề xuất đã duyệt.

### 2. Backend (FastAPI — Port 8000)
```bash
cd backend
copy .env.example .env
# Cập nhật DATABASE_URL, GEMINI_API_KEY và SMTP nếu dùng email thật
python -m pip install -r requirements.txt
python -m pytest -v
uvicorn app.main:app --reload --port 8000
```
Swagger UI: [http://localhost:8000/docs](http://localhost:8000/docs)

### 3. Frontend (Next.js 15 — Port 3000)
```bash
cd frontend
copy .env.example .env.local
npm install
npm run dev
```
Truy cập: [http://localhost:3000](http://localhost:3000)

Mặc định đăng ký công khai bị tắt để tránh chiếm dụng hồ sơ nhân sự theo email. Nếu cần bật cho môi trường thử nghiệm, đặt `PUBLIC_REGISTRATION_ENABLED=true` ở backend và `NEXT_PUBLIC_PUBLIC_REGISTRATION_ENABLED=true` ở frontend; production nên giữ `false`.

---

## 🔑 Tài khoản trải nghiệm
- **HR Admin:** `hr@gts.vn`
- **Giám đốc điều hành (Director):** `director@gts.vn`
- **Trưởng phòng ban (Manager):** `manager@gts.vn`
- **Nhân viên:** `employee@gts.vn`

---

## ☁️ Triển khai Cloud (Production)
Chi tiết xem tại tài liệu [DEPLOY_CLOUD.md](DEPLOY_CLOUD.md) hướng dẫn deploy 1-click lên:
- **Database:** Neon Serverless PostgreSQL / Supabase
- **Backend:** Render (`render.yaml` & `Dockerfile`)
- **Frontend:** Vercel (`vercel.json`)
