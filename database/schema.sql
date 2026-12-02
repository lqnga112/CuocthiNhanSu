-- ============================================================================
-- TALENTFLOW AI (V4) - POSTGRESQL SCHEMA (CHẠY TRỰC TIẾP TRÊN PGADMIN)
-- ============================================================================
-- Dọn dẹp nếu chạy lại từ đầu
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO public;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Cấu hình hệ thống (ngưỡng phê duyệt X%)
CREATE TABLE system_configs (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT
);

-- 2. Phòng ban
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(30) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    manager_user_id UUID
);

-- 3. Vị trí công việc (tách riêng required_education_level cho Điều 25 BLLĐ 2019, gắn với phòng ban)
CREATE TABLE positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(30) UNIQUE NOT NULL,
    title VARCHAR(150) NOT NULL,
    department_id UUID REFERENCES departments(id),
    required_education_level VARCHAR(30) NOT NULL CHECK (
        required_education_level IN ('manager_statutory', 'college_plus', 'vocational', 'other')
    ),
    is_management_role BOOLEAN NOT NULL DEFAULT FALSE
);

-- 4. Hồ sơ nhân sự chính thức (Mã định danh duy nhất, không xóa cứng)
CREATE TABLE employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_code VARCHAR(30) UNIQUE NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    national_id VARCHAR(20) UNIQUE NOT NULL,
    dob DATE,
    gender VARCHAR(20),
    hometown TEXT,
    permanent_address TEXT,
    phone VARCHAR(30),
    email VARCHAR(150) UNIQUE,
    bank_account VARCHAR(60),
    department_id UUID REFERENCES departments(id),
    position_id UUID REFERENCES positions(id),
    level_name VARCHAR(50) DEFAULT 'Junior',
    current_status VARCHAR(30) NOT NULL DEFAULT 'probation' CHECK (
        current_status IN ('probation', 'active', 'resigned')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tài khoản người dùng (4 role: employee, hr_admin, dept_manager, director)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    role VARCHAR(30) NOT NULL CHECK (role IN ('employee', 'hr_admin', 'dept_manager', 'director')),
    department_id UUID REFERENCES departments(id),
    employee_id UUID REFERENCES employees(id),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    token_version INT NOT NULL DEFAULT 1,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE departments
    ADD CONSTRAINT fk_dept_manager FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE SET NULL;

-- 6. Đợt làm việc (Hỗ trợ Rehire không ghi đè lịch sử cũ)
CREATE TABLE employment_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    period_number INT NOT NULL DEFAULT 1,
    hire_date DATE NOT NULL,
    leave_date DATE,
    leave_type VARCHAR(40) CHECK (leave_type IN ('voluntary', 'terminated', 'unauthorized_absence')),
    leave_reason TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (employee_id, period_number)
);

-- 7. Đề xuất ứng viên: Trưởng phòng lập, Giám đốc duyệt trước khi gửi liên kết
CREATE TABLE candidate_offers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    department_id UUID NOT NULL REFERENCES departments(id),
    position_id UUID NOT NULL REFERENCES positions(id),
    proposed_salary NUMERIC(15, 2) NOT NULL CHECK (proposed_salary > 0),
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'returned', 'approved', 'rejected')),
    created_by UUID NOT NULL REFERENCES users(id),
    decided_by UUID REFERENCES users(id),
    decided_at TIMESTAMPTZ,
    feedback_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_candidate_offers_open_email ON candidate_offers (lower(email))
WHERE status IN ('pending', 'returned', 'approved');

-- 8. Magic Link Tokens (SHA-256 hash, dùng 1 lần, hạn theo đồng hồ thật)
CREATE TABLE onboarding_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash VARCHAR(128) UNIQUE NOT NULL,
    email VARCHAR(150) NOT NULL,
    target_department_id UUID REFERENCES departments(id),
    target_position_id UUID REFERENCES positions(id),
    proposed_salary NUMERIC(15, 2) NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id),
    offer_id UUID REFERENCES candidate_offers(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_onboarding_tokens_offer_id ON onboarding_tokens (offer_id);

-- 8. Bảng staging Onboarding (Nhân viên chỉ ghi vào đây, HR duyệt mới sang employees)
CREATE TABLE onboarding_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_id UUID REFERENCES onboarding_tokens(id),
    full_name VARCHAR(150) NOT NULL,
    national_id VARCHAR(20) NOT NULL,
    dob DATE,
    gender VARCHAR(20),
    hometown TEXT,
    permanent_address TEXT,
    issue_date DATE,
    id_expiry_date DATE,
    phone VARCHAR(30),
    email VARCHAR(150) NOT NULL,
    bank_account VARCHAR(60),
    education TEXT,
    extraction_source VARCHAR(20) NOT NULL CHECK (extraction_source IN ('qr', 'gemini', 'manual')),
    id_card_front_path TEXT,
    id_card_back_path TEXT,
    cv_path TEXT,
    attachment_filename VARCHAR(200),
    attachment_mime VARCHAR(100),
    attachment_data_b64 TEXT,
    employee_confirmed_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    reject_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Hợp đồng lao động (Bitemporal + Chống chồng lấn bản ghi chưa superseded)
CREATE TABLE contracts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    period_id UUID NOT NULL REFERENCES employment_periods(id),
    contract_code VARCHAR(50) UNIQUE NOT NULL,
    contract_type VARCHAR(30) NOT NULL CHECK (contract_type IN ('probation', 'fixed_term', 'indefinite')),
    position_id UUID NOT NULL REFERENCES positions(id),
    salary NUMERIC(15, 2) NOT NULL,
    base_salary_reference NUMERIC(15, 2),
    valid_from DATE NOT NULL,
    valid_to DATE,
    valid_range DATERANGE GENERATED ALWAYS AS (
        daterange(valid_from, valid_to + 1, '[)')
    ) STORED,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    superseded_at TIMESTAMPTZ,
    superseded_by UUID REFERENCES contracts(id),
    is_foreign_or_elderly_exception BOOLEAN NOT NULL DEFAULT FALSE,
    employee_signed_at TIMESTAMPTZ,
    signature_data_url TEXT,
    signature_hash VARCHAR(128),
    signer_ip VARCHAR(64),
    status VARCHAR(30) NOT NULL DEFAULT 'draft' CHECK (
        status IN ('draft', 'pending_approval', 'active', 'expired', 'terminated')
    ),
    reason TEXT,
    created_by UUID REFERENCES users(id),
    EXCLUDE USING gist ((employee_id::text) WITH =, valid_range WITH &&)
        WHERE (superseded_at IS NULL AND status = 'active')
);

-- 10. Lịch sử điều chuyển & quá trình công tác (Bitemporal)
CREATE TABLE career_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    period_id UUID NOT NULL REFERENCES employment_periods(id),
    movement_type VARCHAR(40) NOT NULL CHECK (
        movement_type IN ('onboard', 'probation_to_official', 'transfer', 'promotion', 'retroactive_fix')
    ),
    department_id UUID NOT NULL REFERENCES departments(id),
    position_id UUID NOT NULL REFERENCES positions(id),
    level_name VARCHAR(50) NOT NULL,
    salary NUMERIC(15, 2) NOT NULL,
    valid_from DATE NOT NULL,
    valid_to DATE,
    valid_range DATERANGE GENERATED ALWAYS AS (
        daterange(valid_from, valid_to + 1, '[)')
    ) STORED,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    superseded_at TIMESTAMPTZ,
    superseded_by UUID REFERENCES career_movements(id),
    is_retroactive BOOLEAN NOT NULL DEFAULT FALSE,
    reason TEXT NOT NULL,
    created_by UUID REFERENCES users(id),
    EXCLUDE USING gist ((employee_id::text) WITH =, valid_range WITH &&)
        WHERE (superseded_at IS NULL)
);

-- 11. Checklist Offboarding (Template & Items)
CREATE TABLE checklist_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_name VARCHAR(200) NOT NULL,
    category VARCHAR(50) NOT NULL
);

CREATE TABLE checklist_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    period_id UUID NOT NULL REFERENCES employment_periods(id),
    item_name VARCHAR(200) NOT NULL,
    category VARCHAR(50) NOT NULL,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    completed_by UUID REFERENCES users(id),
    completed_at TIMESTAMPTZ
);

-- 12. Theo dõi cam kết bảo mật (NDA) sau nghỉ việc
CREATE TABLE nda_tracking (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    period_id UUID NOT NULL REFERENCES employment_periods(id),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Hàng chờ phê duyệt (Tách nhiệm vụ: Người duyệt != Người tạo != Đối tượng)
CREATE TABLE approval_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_type VARCHAR(40) NOT NULL CHECK (
        request_type IN ('contract_new', 'contract_renew', 'movement', 'retroactive_fix', 'offboarding', 'rehire')
    ),
    target_employee_id UUID NOT NULL REFERENCES employees(id),
    target_entity_id UUID,
    payload_json JSONB NOT NULL,
    diff_summary_json JSONB,
    legal_warnings_json JSONB,
    required_approver_role VARCHAR(30) NOT NULL CHECK (required_approver_role IN ('dept_manager', 'director')),
    created_by UUID NOT NULL REFERENCES users(id),
    approved_by UUID REFERENCES users(id),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reject_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decided_at TIMESTAMPTZ,
    CONSTRAINT chk_segregation_of_duties CHECK (approved_by IS NULL OR approved_by <> created_by)
);

-- 14. Thông báo hệ thống
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    title VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Nhật ký kiểm toán bất biến (Immutable Audit Log)
CREATE TABLE audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id UUID,
    actor_role VARCHAR(30),
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id TEXT,
    details_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION fn_block_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is immutable: UPDATE and DELETE are strictly prohibited';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_immutable_audit_logs
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION fn_block_audit_log_mutation();

REVOKE UPDATE, DELETE ON TABLE audit_logs FROM PUBLIC;

-- ============================================================================
-- PII MASKING Ở TẦNG DATABASE (THEO ROLE & PHÒNG BAN)
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_mask_national_id(p_nid TEXT, p_role TEXT)
RETURNS TEXT AS $$
BEGIN
    IF p_nid IS NULL THEN RETURN 'Chưa đủ dữ liệu'; END IF;
    IF p_role = 'director' THEN RETURN p_nid; END IF;
    IF length(p_nid) >= 8 THEN
        RETURN substr(p_nid, 1, 4) || '****' || substr(p_nid, length(p_nid) - 3, 4);
    END IF;
    RETURN '****';
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION fn_get_employees_by_role(
    p_role TEXT,
    p_user_dept_id UUID,
    p_user_emp_id UUID
)
RETURNS TABLE (
    id UUID,
    employee_code VARCHAR,
    full_name VARCHAR,
    national_id_display TEXT,
    phone_display TEXT,
    email VARCHAR,
    department_id UUID,
    department_name VARCHAR,
    position_id UUID,
    position_title VARCHAR,
    required_education_level VARCHAR,
    level_name VARCHAR,
    current_status VARCHAR,
    current_salary_display TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        e.id,
        e.employee_code,
        e.full_name,
        CASE
            WHEN p_role = 'director' OR (p_role = 'employee' AND e.id = p_user_emp_id)
                THEN e.national_id::TEXT
            ELSE fn_mask_national_id(e.national_id, p_role)
        END AS national_id_display,
        CASE
            WHEN e.phone IS NULL THEN 'Chưa đủ dữ liệu'
            WHEN p_role = 'director' OR (p_role = 'employee' AND e.id = p_user_emp_id)
                THEN e.phone::TEXT
            ELSE substr(e.phone, 1, 3) || '****' || right(e.phone, 3)
        END AS phone_display,
        e.email,
        e.department_id,
        d.name AS department_name,
        e.position_id,
        p.title AS position_title,
        p.required_education_level,
        e.level_name,
        e.current_status,
        CASE
            WHEN c.salary IS NULL THEN 'Chưa đủ dữ liệu'
            WHEN p_role IN ('director', 'hr_admin') THEN to_char(c.salary, 'FM999,999,999') || ' VNĐ'
            WHEN p_role = 'dept_manager' AND e.department_id = p_user_dept_id
                THEN to_char(c.salary, 'FM999,999,999') || ' VNĐ'
            WHEN p_role = 'employee' AND e.id = p_user_emp_id
                THEN to_char(c.salary, 'FM999,999,999') || ' VNĐ'
            ELSE '***.*** VNĐ (Ẩn theo quyền)'
        END AS current_salary_display
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN positions p ON p.id = e.position_id
    LEFT JOIN LATERAL (
        SELECT ct.salary FROM contracts ct
        WHERE ct.employee_id = e.id AND ct.superseded_at IS NULL AND ct.status = 'active'
        ORDER BY ct.valid_from DESC LIMIT 1
    ) c ON TRUE
    WHERE (
        p_role IN ('director', 'hr_admin')
        OR (p_role = 'dept_manager' AND e.department_id = p_user_dept_id)
        OR (p_role = 'employee' AND e.id = p_user_emp_id)
    )
    ORDER BY e.employee_code;
END;
$$ LANGUAGE plpgsql STABLE;
