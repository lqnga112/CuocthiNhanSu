-- ============================================================================
-- TALENTFLOW AI V5 - PRODUCTION UPGRADE MIGRATION (IDEMPOTENT / CLOUD-SAFE)
-- ============================================================================

-- 1. Nâng cấp bảng users: trạng thái khóa/mở tài khoản, yêu cầu đổi mật khẩu lần đầu & phiên bản token
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- 2. Nâng cấp bảng onboarding_submissions: lưu file đính kèm bảo mật trong DB (hỗ trợ Cloud stateless)
-- Sẽ tự động xóa trắng (NULL) ảnh CCCD gốc ngay sau khi HR bấm Duyệt theo Luật BVDLCN 91/2025/QH15 & NĐ 13
ALTER TABLE onboarding_submissions ADD COLUMN IF NOT EXISTS attachment_filename VARCHAR(200);
ALTER TABLE onboarding_submissions ADD COLUMN IF NOT EXISTS attachment_mime VARCHAR(100);
ALTER TABLE onboarding_submissions ADD COLUMN IF NOT EXISTS attachment_data_b64 TEXT;

-- 3. Nâng cấp bảng contracts: lưu chữ ký tay điện tử (Canvas PNG), mã băm toàn vẹn SHA-256 & IP xác thực
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signature_data_url TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signature_hash VARCHAR(128);
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS signer_ip VARCHAR(64);

-- 4. Bổ sung cấu hình mặc định hệ thống cho tầm nhìn cảnh báo hợp đồng
INSERT INTO system_configs (key, value, description)
VALUES ('default_alert_horizon_days', '30', 'Số ngày cảnh báo trước khi hợp đồng lao động hết hạn')
ON CONFLICT (key) DO NOTHING;
