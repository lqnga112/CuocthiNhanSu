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
            WHEN p_role IN ('director', 'hr_admin') OR (p_role = 'employee' AND e.id = p_user_emp_id)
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
