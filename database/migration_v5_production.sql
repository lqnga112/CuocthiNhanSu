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

-- 5. Nâng cấp bảng positions gắn với phòng ban (department_id) & bổ sung cơ cấu công ty thực tế
ALTER TABLE positions ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id);

INSERT INTO departments (id, code, name) VALUES
('11111111-1111-1111-1111-111111111104', 'BOD',   'Ban Giám đốc'),
('11111111-1111-1111-1111-111111111105', 'SALES', 'Phòng Kinh doanh & Phát triển thị trường'),
('11111111-1111-1111-1111-111111111106', 'FIN',   'Phòng Tài chính - Kế toán'),
('11111111-1111-1111-1111-111111111107', 'MKT',   'Phòng Marketing & Truyền thông'),
('11111111-1111-1111-1111-111111111108', 'PROD',  'Phòng Sản phẩm & Thiết kế')
ON CONFLICT (code) DO NOTHING;

-- Gán phòng ban cho các vị trí hiện có (chỉ cập nhật nếu chưa có department_id)
UPDATE positions SET department_id = '11111111-1111-1111-1111-111111111104' WHERE code = 'CEO' AND department_id IS NULL;
UPDATE positions SET department_id = '11111111-1111-1111-1111-111111111101' WHERE code IN ('DEV_FE', 'DEV_BE', 'DEPT_MGR') AND department_id IS NULL;
UPDATE positions SET department_id = '11111111-1111-1111-1111-111111111103' WHERE code IN ('IT_SUP', 'ADMIN_S') AND department_id IS NULL;

-- Bổ sung danh mục vị trí thực tế theo từng phòng ban
INSERT INTO positions (id, code, title, department_id, required_education_level, is_management_role) VALUES
-- Ban Giám đốc (BOD)
('22222222-2222-2222-2222-222222222207', 'CTO',       'Giám đốc Công nghệ (CTO)',                     '11111111-1111-1111-1111-111111111104', 'manager_statutory', TRUE),
('22222222-2222-2222-2222-222222222208', 'CFO',       'Giám đốc Tài chính (CFO)',                     '11111111-1111-1111-1111-111111111104', 'manager_statutory', TRUE),
-- Khối Kỹ thuật & Phần mềm (TECH)
('22222222-2222-2222-2222-222222222209', 'DEVOPS',    'Kỹ sư DevOps & Hạ tầng Cloud',                 '11111111-1111-1111-1111-111111111101', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222210', 'QA_QC',     'Kỹ sư Kiểm thử Phần mềm (QA/QC)',             '11111111-1111-1111-1111-111111111101', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222211', 'TECH_LEAD', 'Trưởng nhóm Kỹ thuật (Tech Lead)',             '11111111-1111-1111-1111-111111111101', 'college_plus', TRUE),
-- Phòng Hành chính Nhân sự (HR)
('22222222-2222-2222-2222-222222222212', 'HR_GEN',    'Chuyên viên Nhân sự Tổng hợp (HR Generalist)', '11111111-1111-1111-1111-111111111102', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222213', 'HR_TA',     'Chuyên viên Tuyển dụng (Talent Acquisition)',  '11111111-1111-1111-1111-111111111102', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222214', 'HR_CB',     'Chuyên viên Tiền lương & Phúc lợi (C&B)',      '11111111-1111-1111-1111-111111111102', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222215', 'HR_MGR',    'Trưởng phòng Hành chính Nhân sự',              '11111111-1111-1111-1111-111111111102', 'college_plus', TRUE),
-- Phòng Vận hành & Hỗ trợ (OPS)
('22222222-2222-2222-2222-222222222216', 'OPS_SPEC',  'Chuyên viên Vận hành & CSKH',                  '11111111-1111-1111-1111-111111111103', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222217', 'OPS_MGR',   'Trưởng phòng Vận hành & Hỗ trợ',               '11111111-1111-1111-1111-111111111103', 'college_plus', TRUE),
-- Phòng Kinh doanh & Phát triển thị trường (SALES)
('22222222-2222-2222-2222-222222222218', 'SALES_B2B', 'Chuyên viên Kinh doanh Giải pháp B2B',         '11111111-1111-1111-1111-111111111105', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222219', 'SALES_AM',  'Chuyên viên Quản lý Khách hàng (Account Mgr)', '11111111-1111-1111-1111-111111111105', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222220', 'SALES_MGR', 'Trưởng phòng Kinh doanh',                      '11111111-1111-1111-1111-111111111105', 'college_plus', TRUE),
-- Phòng Tài chính - Kế toán (FIN)
('22222222-2222-2222-2222-222222222221', 'ACC_GEN',   'Kế toán Tổng hợp',                             '11111111-1111-1111-1111-111111111106', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222222', 'ACC_AP',    'Kế toán Thanh toán & Công nợ',                 '11111111-1111-1111-1111-111111111106', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222223', 'ACC_CHIEF', 'Kế toán trưởng',                               '11111111-1111-1111-1111-111111111106', 'manager_statutory', TRUE),
-- Phòng Marketing & Truyền thông (MKT)
('22222222-2222-2222-2222-222222222224', 'MKT_DIG',   'Chuyên viên Digital Marketing',                '11111111-1111-1111-1111-111111111107', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222225', 'MKT_CONT',  'Chuyên viên Nội dung & Thương hiệu',           '11111111-1111-1111-1111-111111111107', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222226', 'MKT_MGR',   'Trưởng phòng Marketing',                       '11111111-1111-1111-1111-111111111107', 'college_plus', TRUE),
-- Phòng Sản phẩm & Thiết kế (PROD)
('22222222-2222-2222-2222-222222222227', 'PROD_PO',   'Quản lý Sản phẩm (Product Owner / PM)',        '11111111-1111-1111-1111-111111111108', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222228', 'PROD_BA',   'Chuyên viên Phân tích Nghiệp vụ (BA)',         '11111111-1111-1111-1111-111111111108', 'college_plus', FALSE),
('22222222-2222-2222-2222-222222222229', 'PROD_UX',   'Chuyên viên Thiết kế UI/UX',                   '11111111-1111-1111-1111-111111111108', 'college_plus', FALSE)
ON CONFLICT (code) DO UPDATE SET department_id = COALESCE(positions.department_id, EXCLUDED.department_id);

-- 6. Đảm bảo mọi nhân sự có đợt làm việc đều có ít nhất 1 mốc quá trình công tác ban đầu để hiển thị Timeline & Time-Travel
INSERT INTO career_movements (employee_id, period_id, movement_type, department_id, position_id, level_name, salary, valid_from, valid_to, reason)
SELECT
    e.id,
    ep.id,
    'onboard',
    e.department_id,
    e.position_id,
    COALESCE(e.level_name, 'Junior'),
    COALESCE((SELECT c.salary FROM contracts c WHERE c.employee_id = e.id AND c.superseded_at IS NULL ORDER BY c.valid_from ASC LIMIT 1), 15000000),
    ep.hire_date,
    ep.leave_date,
    'Tiếp nhận nhân sự ban đầu vào công ty'
FROM employees e
JOIN employment_periods ep ON ep.employee_id = e.id
WHERE NOT EXISTS (
    SELECT 1 FROM career_movements m WHERE m.period_id = ep.id AND m.superseded_at IS NULL
);

-- 7. Bổ sung mốc 'onboard' ban đầu cho nhân sự có hire_date sớm hơn mốc movement đầu tiên (tránh đứt gãy lịch sử)
INSERT INTO career_movements (employee_id, period_id, movement_type, department_id, position_id, level_name, salary, valid_from, valid_to, reason)
SELECT
    e.id,
    ep.id,
    'onboard',
    e.department_id,
    e.position_id,
    'Junior',
    12000000,
    ep.hire_date,
    (SELECT MIN(m.valid_from) - 1 FROM career_movements m WHERE m.period_id = ep.id AND m.superseded_at IS NULL),
    'Tiếp nhận nhân sự ban đầu vào công ty'
FROM employees e
JOIN employment_periods ep ON ep.employee_id = e.id
WHERE ep.hire_date < (SELECT MIN(m.valid_from) FROM career_movements m WHERE m.period_id = ep.id AND m.superseded_at IS NULL)
  AND NOT EXISTS (
      SELECT 1 FROM career_movements m WHERE m.period_id = ep.id AND m.superseded_at IS NULL AND m.valid_from = ep.hire_date
  );

-- 8. Cập nhật fn_get_employees_by_role để HR Admin xem được CCCD và mức lương phục vụ soạn hợp đồng & điều chuyển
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
            WHEN p_role IN ('director', 'hr_admin') OR (p_role = 'employee' AND e.id = p_user_emp_id)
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
$$ LANGUAGE plpgsql;

-- 9. Bổ sung nhân sự mẫu cho tất cả 8 phòng ban (BOD, FIN, SALES, MKT, PROD) + lịch sử công tác & điều chuyển đa mốc
INSERT INTO employees (id, employee_code, full_name, national_id, dob, gender, phone, email, department_id, position_id, level_name, current_status) VALUES
('33333333-3333-3333-3333-333333333321', 'GTS-021', 'Nguyễn Hoàng Nam',   '001088000221', '1988-05-12', 'Nam', '0913000221', 'namnh@gts.vn',    '11111111-1111-1111-1111-111111111104', '22222222-2222-2222-2222-222222222207', 'C-Level',  'active'),
('33333333-3333-3333-3333-333333333322', 'GTS-022', 'Trần Thị Thu Hương', '001190000222', '1990-09-18', 'Nữ',  '0913000222', 'huongttt@gts.vn', '11111111-1111-1111-1111-111111111106', '22222222-2222-2222-2222-222222222223', 'Manager',  'active'),
('33333333-3333-3333-3333-333333333323', 'GTS-023', 'Lê Minh Tuấn',       '034096000223', '1996-02-24', 'Nam', '0913000223', 'tuanlm@gts.vn',   '11111111-1111-1111-1111-111111111106', '22222222-2222-2222-2222-222222222221', 'Middle',   'active'),
('33333333-3333-3333-3333-333333333324', 'GTS-024', 'Phạm Gia Huy',       '001091000224', '1991-11-03', 'Nam', '0913000224', 'huypg@gts.vn',    '11111111-1111-1111-1111-111111111105', '22222222-2222-2222-2222-222222222220', 'Manager',  'active'),
('33333333-3333-3333-3333-333333333325', 'GTS-025', 'Đỗ Ngọc Ánh',        '036198000225', '1998-07-15', 'Nữ',  '0913000225', 'anhdn@gts.vn',    '11111111-1111-1111-1111-111111111105', '22222222-2222-2222-2222-222222222218', 'Junior',   'active'),
('33333333-3333-3333-3333-333333333326', 'GTS-026', 'Vũ Hải Yến',         '001193000226', '1993-04-09', 'Nữ',  '0913000226', 'yenvh@gts.vn',    '11111111-1111-1111-1111-111111111107', '22222222-2222-2222-2222-222222222226', 'Manager',  'active'),
('33333333-3333-3333-3333-333333333327', 'GTS-027', 'Hoàng Minh Khôi',    '001094000227', '1994-12-20', 'Nam', '0913000227', 'khoihm@gts.vn',   '11111111-1111-1111-1111-111111111108', '22222222-2222-2222-2222-222222222227', 'Senior',   'active'),
('33333333-3333-3333-3333-333333333328', 'GTS-028', 'Nguyễn Thảo Vy',     '001199000228', '1999-08-27', 'Nữ',  '0913000228', 'vynt@gts.vn',     '11111111-1111-1111-1111-111111111108', '22222222-2222-2222-2222-222222222229', 'Middle',   'active')
ON CONFLICT (employee_code) DO NOTHING;

-- Đợt làm việc cho 8 nhân sự mới (thâm niên từ 1-3 năm)
INSERT INTO employment_periods (id, employee_id, period_number, hire_date, status) VALUES
('55555555-5555-5555-5555-555555555521', '33333333-3333-3333-3333-333333333321', 1, '2023-03-01', 'active'),
('55555555-5555-5555-5555-555555555522', '33333333-3333-3333-3333-333333333322', 1, '2024-01-15', 'active'),
('55555555-5555-5555-5555-555555555523', '33333333-3333-3333-3333-333333333323', 1, '2025-02-01', 'active'),
('55555555-5555-5555-5555-555555555524', '33333333-3333-3333-3333-333333333324', 1, '2024-05-01', 'active'),
('55555555-5555-5555-5555-555555555525', '33333333-3333-3333-3333-333333333325', 1, '2025-09-01', 'active'),
('55555555-5555-5555-5555-555555555526', '33333333-3333-3333-3333-333333333326', 1, '2024-07-01', 'active'),
('55555555-5555-5555-5555-555555555527', '33333333-3333-3333-3333-333333333327', 1, '2024-09-01', 'active'),
('55555555-5555-5555-5555-555555555528', '33333333-3333-3333-3333-333333333328', 1, '2025-06-01', 'active')
ON CONFLICT (employee_id, period_number) DO NOTHING;

-- Hợp đồng hiệu lực cho 8 nhân sự mới
INSERT INTO contracts (employee_id, period_id, contract_code, contract_type, position_id, salary, base_salary_reference, valid_from, valid_to, status, reason) VALUES
('33333333-3333-3333-3333-333333333321', '55555555-5555-5555-5555-555555555521', 'HD-CT-0021', 'indefinite', '22222222-2222-2222-2222-222222222207', 68000000, 68000000, '2024-09-01', NULL, 'active', 'Bổ nhiệm Giám đốc Công nghệ (CTO)'),
('33333333-3333-3333-3333-333333333322', '55555555-5555-5555-5555-555555555522', 'HD-CT-0022', 'indefinite', '22222222-2222-2222-2222-222222222223', 42000000, 42000000, '2025-04-01', NULL, 'active', 'Bổ nhiệm Kế toán trưởng'),
('33333333-3333-3333-3333-333333333323', '55555555-5555-5555-5555-555555555523', 'HD-CT-0023', 'fixed_term', '22222222-2222-2222-2222-222222222221', 21000000, 21000000, '2025-04-01', '2027-03-31', 'active', 'Hợp đồng chính thức Kế toán Tổng hợp'),
('33333333-3333-3333-3333-333333333324', '55555555-5555-5555-5555-555555555524', 'HD-CT-0024', 'fixed_term', '22222222-2222-2222-2222-222222222220', 36000000, 36000000, '2025-07-01', '2027-06-30', 'active', 'Bổ nhiệm Trưởng phòng Kinh doanh'),
('33333333-3333-3333-3333-333333333325', '55555555-5555-5555-5555-555555555525', 'HD-CT-0025', 'fixed_term', '22222222-2222-2222-2222-222222222218', 16500000, 16500000, '2025-11-01', '2026-12-31', 'active', 'Chuyển chính thức Kinh doanh B2B'),
('33333333-3333-3333-3333-333333333326', '55555555-5555-5555-5555-555555555526', 'HD-CT-0026', 'fixed_term', '22222222-2222-2222-2222-222222222226', 32000000, 32000000, '2025-09-01', '2027-08-31', 'active', 'Bổ nhiệm Trưởng phòng Marketing'),
('33333333-3333-3333-3333-333333333327', '55555555-5555-5555-5555-555555555527', 'HD-CT-0027', 'fixed_term', '22222222-2222-2222-2222-222222222227', 34000000, 34000000, '2025-11-01', '2027-10-31', 'active', 'Điều chuyển từ TECH sang PROD làm Product Owner'),
('33333333-3333-3333-3333-333333333328', '55555555-5555-5555-5555-555555555528', 'HD-CT-0028', 'fixed_term', '22222222-2222-2222-2222-222222222229', 22000000, 22000000, '2025-08-01', '2027-07-31', 'active', 'Hợp đồng chính thức UI/UX Designer')
ON CONFLICT (contract_code) DO NOTHING;

-- Lịch sử quá trình công tác đa mốc & điều chuyển phòng ban rõ ràng cho nhân sự mới (chỉ chèn nếu chưa có)
INSERT INTO career_movements (employee_id, period_id, movement_type, department_id, position_id, level_name, salary, valid_from, valid_to, reason)
SELECT v.emp_id, v.per_id, v.mtype, v.dept_id, v.pos_id, v.lvl, v.sal, v.vf, v.vt, v.rsn
FROM (VALUES
    -- GTS-021: TECH (Tech Lead) -> BOD (CTO)
    ('33333333-3333-3333-3333-333333333321'::uuid, '55555555-5555-5555-5555-555555555521'::uuid, 'onboard',  '11111111-1111-1111-1111-111111111101'::uuid, '22222222-2222-2222-2222-222222222211'::uuid, 'Lead',    42000000, '2023-03-01'::date, '2024-08-31'::date, 'Tiếp nhận vị trí Tech Lead khối Công nghệ'),
    ('33333333-3333-3333-3333-333333333321'::uuid, '55555555-5555-5555-5555-555555555521'::uuid, 'promotion','11111111-1111-1111-1111-111111111104'::uuid, '22222222-2222-2222-2222-222222222207'::uuid, 'C-Level', 68000000, '2024-09-01'::date, NULL,               'Bổ nhiệm Giám đốc Công nghệ (CTO) vào Ban Giám đốc'),
    -- GTS-022: FIN (Kế toán tổng hợp) -> FIN (Kế toán trưởng)
    ('33333333-3333-3333-3333-333333333322'::uuid, '55555555-5555-5555-5555-555555555522'::uuid, 'onboard',  '11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222221'::uuid, 'Senior',  28000000, '2024-01-15'::date, '2025-03-31'::date, 'Tiếp nhận Kế toán Tổng hợp'),
    ('33333333-3333-3333-3333-333333333322'::uuid, '55555555-5555-5555-5555-555555555522'::uuid, 'promotion','11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222223'::uuid, 'Manager', 42000000, '2025-04-01'::date, NULL,               'Bổ nhiệm Kế toán trưởng'),
    -- GTS-023: FIN
    ('33333333-3333-3333-3333-333333333323'::uuid, '55555555-5555-5555-5555-555555555523'::uuid, 'onboard',               '11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'Junior', 15000000, '2025-02-01'::date, '2025-03-31'::date, 'Thử việc Kế toán Thanh toán & Công nợ'),
    ('33333333-3333-3333-3333-333333333323'::uuid, '55555555-5555-5555-5555-555555555523'::uuid, 'probation_to_official', '11111111-1111-1111-1111-111111111106'::uuid, '22222222-2222-2222-2222-222222222221'::uuid, 'Middle', 21000000, '2025-04-01'::date, NULL,               'Đạt thử việc, chuyển chính thức Kế toán Tổng hợp'),
    -- GTS-024: SALES (Account Mgr -> Sales Manager)
    ('33333333-3333-3333-3333-333333333324'::uuid, '55555555-5555-5555-5555-555555555524'::uuid, 'onboard',  '11111111-1111-1111-1111-111111111105'::uuid, '22222222-2222-2222-2222-222222222219'::uuid, 'Senior',  26000000, '2024-05-01'::date, '2025-06-30'::date, 'Tiếp nhận Account Manager B2B'),
    ('33333333-3333-3333-3333-333333333324'::uuid, '55555555-5555-5555-5555-555555555524'::uuid, 'promotion','11111111-1111-1111-1111-111111111105'::uuid, '22222222-2222-2222-2222-222222222220'::uuid, 'Manager', 36000000, '2025-07-01'::date, NULL,               'Thăng cấp Trưởng phòng Kinh doanh'),
    -- GTS-025: OPS (CSKH) -> SALES (B2B)
    ('33333333-3333-3333-3333-333333333325'::uuid, '55555555-5555-5555-5555-555555555525'::uuid, 'onboard',  '11111111-1111-1111-1111-111111111103'::uuid, '22222222-2222-2222-2222-222222222216'::uuid, 'Junior',  13000000, '2025-09-01'::date, '2025-10-31'::date, 'Thử việc Chuyên viên Vận hành & CSKH'),
    ('33333333-3333-3333-3333-333333333325'::uuid, '55555555-5555-5555-5555-555555555525'::uuid, 'transfer', '11111111-1111-1111-1111-111111111105'::uuid, '22222222-2222-2222-2222-222222222218'::uuid, 'Junior',  16500000, '2025-11-01'::date, NULL,               'Điều chuyển sang Phòng Kinh doanh B2B sau thử việc'),
    -- GTS-026: MKT
    ('33333333-3333-3333-3333-333333333326'::uuid, '55555555-5555-5555-5555-555555555526'::uuid, 'onboard',  '11111111-1111-1111-1111-111111111107'::uuid, '22222222-2222-2222-2222-222222222224'::uuid, 'Senior',  23000000, '2024-07-01'::date, '2025-08-31'::date, 'Tiếp nhận Chuyên viên Digital Marketing'),
    ('33333333-3333-3333-3333-333333333326'::uuid, '55555555-5555-5555-5555-555555555526'::uuid, 'promotion','11111111-1111-1111-1111-111111111107'::uuid, '22222222-2222-2222-2222-222222222226'::uuid, 'Manager', 32000000, '2025-09-01'::date, NULL,               'Bổ nhiệm Trưởng phòng Marketing'),
    -- GTS-027: TECH (DEV_BE) -> PROD (Product Owner)
    ('33333333-3333-3333-3333-333333333327'::uuid, '55555555-5555-5555-5555-555555555527'::uuid, 'onboard',  '11111111-1111-1111-1111-111111111101'::uuid, '22222222-2222-2222-2222-222222222203'::uuid, 'Senior',  28000000, '2024-09-01'::date, '2025-10-31'::date, 'Tiếp nhận Kỹ sư Backend khối Công nghệ'),
    ('33333333-3333-3333-3333-333333333327'::uuid, '55555555-5555-5555-5555-555555555527'::uuid, 'transfer', '11111111-1111-1111-1111-111111111108'::uuid, '22222222-2222-2222-2222-222222222227'::uuid, 'Senior',  34000000, '2025-11-01'::date, NULL,               'Điều chuyển sang Phòng Sản phẩm làm Product Owner / PM'),
    -- GTS-028: PROD (UI/UX)
    ('33333333-3333-3333-3333-333333333328'::uuid, '55555555-5555-5555-5555-555555555528'::uuid, 'onboard',               '11111111-1111-1111-1111-111111111108'::uuid, '22222222-2222-2222-2222-222222222229'::uuid, 'Junior', 16000000, '2025-06-01'::date, '2025-07-31'::date, 'Thử việc Thiết kế UI/UX'),
    ('33333333-3333-3333-3333-333333333328'::uuid, '55555555-5555-5555-5555-555555555528'::uuid, 'probation_to_official', '11111111-1111-1111-1111-111111111108'::uuid, '22222222-2222-2222-2222-222222222229'::uuid, 'Middle', 22000000, '2025-08-01'::date, NULL,               'Đạt thử việc, chuyển chính thức UI/UX Designer')
) AS v(emp_id, per_id, mtype, dept_id, pos_id, lvl, sal, vf, vt, rsn)
WHERE NOT EXISTS (
    SELECT 1 FROM career_movements cm WHERE cm.employee_id = v.emp_id AND cm.valid_from = v.vf AND cm.superseded_at IS NULL
);

-- 10. Bổ sung hợp đồng cho 5 nhân sự mẫu còn thiếu (GTS-008, GTS-011, GTS-012, GTS-016, GTS-017) để 100% nhân sự đều có hợp đồng đầy đủ
INSERT INTO contracts (employee_id, period_id, contract_code, contract_type, position_id, salary, base_salary_reference, valid_from, valid_to, status, reason) VALUES
('33333333-3333-3333-3333-333333333308', '55555555-5555-5555-5555-555555555508', 'HD-CT-0008', 'fixed_term', '22222222-2222-2222-2222-222222222202', 18000000, 18000000, '2024-05-01', '2027-04-30', 'active',     'Hợp đồng lao động chính thức 36 tháng'),
('33333333-3333-3333-3333-333333333311', '55555555-5555-5555-5555-555555555511', 'HD-CT-0011', 'indefinite', '22222222-2222-2222-2222-222222222202', 32000000, 32000000, '2024-06-01', NULL,         'active',     'Hợp đồng không xác định thời hạn (Lead)'),
('33333333-3333-3333-3333-333333333312', '55555555-5555-5555-5555-555555555512', 'HD-CT-0012', 'fixed_term', '22222222-2222-2222-2222-222222222202', 16000000, 16000000, '2024-03-01', '2027-02-28', 'active',     'Hợp đồng lao động chính thức'),
('33333333-3333-3333-3333-333333333316', '55555555-5555-5555-5555-555555555516', 'HD-CT-0016', 'fixed_term', '22222222-2222-2222-2222-222222222203', 25000000, 25000000, '2023-04-01', '2026-10-24', 'terminated', 'Hợp đồng cũ trước khi nghỉ việc'),
('33333333-3333-3333-3333-333333333317', '55555555-5555-5555-5555-555555555517', 'HD-CT-0017A','fixed_term', '22222222-2222-2222-2222-222222222202', 17000000, 17000000, '2023-06-01', '2024-08-15', 'terminated', 'Hợp đồng đợt công tác thứ 1'),
('33333333-3333-3333-3333-333333333317', '55555555-5555-5555-5555-555555555519', 'HD-CT-0017', 'fixed_term', '22222222-2222-2222-2222-222222222202', 20000000, 20000000, '2026-11-13', '2027-11-12', 'active',     'Hợp đồng tuyển dụng lại (Đợt 2)')
ON CONFLICT (contract_code) DO NOTHING;
