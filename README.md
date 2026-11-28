# TalentFlow AI (V4) — Local Setup Guide

## 1. Database (PostgreSQL + pgAdmin)
1. Mở **pgAdmin**, tạo database mới tên `talentflow_ai`.
2. Mở **Query Tool** trên `talentflow_ai`, chạy lần lượt:
   - `database/schema.sql` (tạo 15 bảng bitemporal, `btree_gist`, PII masking DB-level, immutable `audit_logs`).
   - `database/seed.sql` (nạp 18 nhân sự mẫu + 4 tài khoản demo, mật khẩu chung: `password123`).

## 2. Backend (FastAPI — Port 8000)
```bash
cd backend
copy .env.example .env   # Sửa DATABASE_URL và GEMINI_API_KEY
python -m pip install -r requirements.txt
python -m pytest -v      # Chạy unit test Điều 20, 25, 26
uvicorn app.main:app --reload --port 8000
```
Swagger API Docs: `http://localhost:8000/docs`

## 3. Frontend (Next.js 15+ — Port 3000)
```bash
cd frontend
copy .env.example .env.local
npm install
npm run dev
```
Truy cập ứng dụng tại: `http://localhost:3000`
