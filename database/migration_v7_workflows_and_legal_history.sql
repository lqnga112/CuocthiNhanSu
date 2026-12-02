-- ============================================================================
-- TALENTFLOW AI V7 - WORKFLOWS, FEEDBACK, DECLINE REASON & LEGAL HISTORY
-- Idempotent migration (safe to run multiple times)
-- ============================================================================

-- 1. Nâng cấp bảng contracts:
--    - Thời hạn xác nhận (confirmation_deadline)
--    - Xác nhận từ Nhân sự (employee_confirmed_at, employee_salary_confirmed)
--    - Xác nhận từ Trưởng phòng (manager_confirmed_by, manager_confirmed_at)
--    - Feedback ngược khi sai thông tin (feedback_note, feedback_by, feedback_at)
--    - Lý do từ chối ký (sign_declined_at, sign_declined_by, sign_decline_reason)
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS confirmation_deadline TIMESTAMPTZ;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS employee_confirmed_at TIMESTAMPTZ;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS employee_salary_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS manager_confirmed_by UUID REFERENCES users(id);
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS manager_confirmed_at TIMESTAMPTZ;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS feedback_note TEXT;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS feedback_by UUID REFERENCES users(id);
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS feedback_at TIMESTAMPTZ;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS sign_declined_at TIMESTAMPTZ;
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS sign_declined_by UUID REFERENCES users(id);
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS sign_decline_reason TEXT;

-- Mở rộng CHECK constraint cho contracts.status
DO $$
DECLARE
    con_name TEXT;
BEGIN
    SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'contracts'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%pending_approval%';
    IF con_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE contracts DROP CONSTRAINT %I', con_name);
    END IF;
END $$;

ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_status_check;
ALTER TABLE contracts ADD CONSTRAINT contracts_status_check CHECK (
    status IN (
        'draft',
        'pending_review',
        'feedback_requested',
        'pending_approval',
        'active',
        'sign_declined',
        'expired',
        'terminated'
    )
);

-- 2. Nâng cấp bảng approval_requests cho luồng duyệt đa cấp:
--    - Luồng Hợp đồng: Nhân sự + Trưởng phòng xác nhận -> Giám đốc duyệt -> Nhân sự nhận HĐ & ký
--    - Luồng Đề xuất lương: Trưởng phòng đề xuất -> Giám đốc duyệt -> Thả xuống HR đồng ý
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS workflow_stage VARCHAR(40) DEFAULT 'standard';
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS confirmation_deadline TIMESTAMPTZ;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS employee_confirmed_at TIMESTAMPTZ;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS employee_salary_confirmed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS manager_confirmed_by UUID REFERENCES users(id);
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS manager_confirmed_at TIMESTAMPTZ;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS director_approved_by UUID REFERENCES users(id);
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS director_approved_at TIMESTAMPTZ;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS hr_confirmed_by UUID REFERENCES users(id);
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS hr_confirmed_at TIMESTAMPTZ;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS feedback_note TEXT;
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS feedback_by UUID REFERENCES users(id);
ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS feedback_at TIMESTAMPTZ;

-- Mở rộng CHECK constraint cho approval_requests.request_type
DO $$
DECLARE
    con_name TEXT;
BEGIN
    SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'approval_requests'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%contract_new%';
    IF con_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE approval_requests DROP CONSTRAINT %I', con_name);
    END IF;
END $$;

ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_request_type_check;
ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_request_type_check CHECK (
    request_type IN ('contract_new', 'contract_renew', 'movement', 'salary_proposal', 'retroactive_fix', 'offboarding', 'rehire')
);

-- Mở rộng CHECK constraint cho approval_requests.required_approver_role (thêm hr_admin và emp_and_manager)
DO $$
DECLARE
    con_name TEXT;
BEGIN
    SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'approval_requests'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%required_approver_role%';
    IF con_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE approval_requests DROP CONSTRAINT %I', con_name);
    END IF;
END $$;

ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_required_approver_role_check;
ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_required_approver_role_check CHECK (
    required_approver_role IN ('dept_manager', 'director', 'hr_admin', 'emp_and_manager')
);

-- Mở rộng CHECK constraint cho approval_requests.status (thêm feedback_requested)
DO $$
DECLARE
    con_name TEXT;
BEGIN
    SELECT c.conname INTO con_name
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'approval_requests'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%pending%'
      AND pg_get_constraintdef(c.oid) LIKE '%approved%';
    IF con_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE approval_requests DROP CONSTRAINT %I', con_name);
    END IF;
END $$;

ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_status_check;
ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_status_check CHECK (
    status IN ('pending', 'approved', 'rejected', 'feedback_requested')
);

-- Cấu hình mặc định thời gian xác nhận hợp đồng (giờ)
INSERT INTO system_configs (key, value, description)
VALUES ('contract_confirmation_hours', '48', 'Thời hạn tối đa (giờ) để Nhân sự và Trưởng phòng xác nhận thông tin & mức lương hợp đồng')
ON CONFLICT (key) DO NOTHING;

-- 3. Bảng lịch sử phiên bản Bộ luật bất biến (KHÔNG BAO GIỜ XÓA VẾT CŨ)
CREATE TABLE IF NOT EXISTS legal_rulebook_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_number INT NOT NULL,
    version_label VARCHAR(30) NOT NULL,
    proposal_id UUID,
    source_code VARCHAR(50) NOT NULL,
    detected_title TEXT,
    affected_article VARCHAR(150) NOT NULL,
    previous_rule_text TEXT NOT NULL,
    new_rule_text TEXT NOT NULL,
    ai_analysis TEXT,
    action VARCHAR(30) NOT NULL CHECK (action IN ('applied', 'dismissed')),
    approved_by UUID,
    approved_by_name VARCHAR(150),
    approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    previous_snapshot_json JSONB,
    new_snapshot_json JSONB
);

ALTER TABLE legal_rulebook_revisions DROP CONSTRAINT IF EXISTS legal_rulebook_revisions_proposal_id_fkey;
ALTER TABLE legal_rulebook_revisions DROP CONSTRAINT IF EXISTS legal_rulebook_revisions_approved_by_fkey;

-- Bảo vệ tính bất biến: cấm UPDATE / DELETE trên legal_rulebook_revisions (lưu vết vĩnh viễn)
CREATE OR REPLACE FUNCTION fn_block_legal_revision_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'legal_rulebook_revisions is immutable: UPDATE and DELETE are strictly prohibited to preserve legal history';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_legal_revisions ON legal_rulebook_revisions;
CREATE TRIGGER trg_immutable_legal_revisions
BEFORE UPDATE OR DELETE ON legal_rulebook_revisions
FOR EACH ROW EXECUTE FUNCTION fn_block_legal_revision_mutation();
