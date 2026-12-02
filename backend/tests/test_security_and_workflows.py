import uuid
from datetime import date, timedelta
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.db import get_conn
from app.main import app
from app.security import create_access_token, hash_password, verify_password

client = TestClient(app, headers={"Origin": "http://localhost:3000"})


@pytest.fixture(autouse=True)
def isolate_client_cookies():
    client.cookies.clear()
    yield
    client.cookies.clear()


@pytest.fixture
def test_env():
    """
    Tạo dữ liệu cô lập cho mỗi test (2 phòng ban, 1 vị trí, 4 người dùng, 2 nhân viên + HĐ),
    và dọn sạch toàn bộ dữ liệu test sau khi chạy xong.
    """
    tag = uuid.uuid4().hex[:8]
    created_user_ids: list[str] = []
    created_emp_ids: list[str] = []
    created_dept_ids: list[str] = []
    created_pos_ids: list[str] = []
    created_token_ids: list[str] = []

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "INSERT INTO departments (code, name) VALUES (%s, %s) RETURNING id",
            (f"TD1-{tag}", f"Test Dept 1 {tag}"),
        )
        dept1_id = str(cur.fetchone()["id"])
        created_dept_ids.append(dept1_id)

        cur.execute(
            "INSERT INTO departments (code, name) VALUES (%s, %s) RETURNING id",
            (f"TD2-{tag}", f"Test Dept 2 {tag}"),
        )
        dept2_id = str(cur.fetchone()["id"])
        created_dept_ids.append(dept2_id)

        cur.execute(
            """
            INSERT INTO positions (code, title, required_education_level, is_management_role)
            VALUES (%s, %s, 'college_plus', FALSE) RETURNING id
            """,
            (f"TP-{tag}", f"Test Engineer {tag}"),
        )
        pos_id = str(cur.fetchone()["id"])
        created_pos_ids.append(pos_id)

        # Employee 1 in dept1
        cur.execute(
            """
            INSERT INTO employees (
                employee_code, full_name, national_id, phone, email,
                department_id, position_id, level_name, current_status
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'Junior', 'active')
            RETURNING id
            """,
            (
                f"EMP1-{tag}",
                f"Nhan Vien Mot {tag}",
                f"001200{tag[:6]}".ljust(12, "1")[:12],
                "0901234567",
                f"emp1.{tag}@test.local",
                dept1_id,
                pos_id,
            ),
        )
        emp1_id = str(cur.fetchone()["id"])
        created_emp_ids.append(emp1_id)

        cur.execute(
            "INSERT INTO employment_periods (employee_id, period_number, hire_date, status) VALUES (%s, 1, %s, 'active') RETURNING id",
            (emp1_id, date.today() - timedelta(days=120)),
        )
        period1_id = str(cur.fetchone()["id"])

        cur.execute(
            """
            INSERT INTO contracts (
                employee_id, period_id, contract_code, contract_type, position_id,
                salary, base_salary_reference, valid_from, valid_to, status, reason
            )
            VALUES (%s, %s, %s, 'fixed_term', %s, 15000000, 15000000, %s, %s, 'active', 'Initial')
            """,
            (emp1_id, period1_id, f"HD-T1-{tag}", pos_id, date.today() - timedelta(days=120), date.today() + timedelta(days=245)),
        )

        # Employee 2 in dept2
        cur.execute(
            """
            INSERT INTO employees (
                employee_code, full_name, national_id, phone, email,
                department_id, position_id, level_name, current_status
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'Junior', 'active')
            RETURNING id
            """,
            (
                f"EMP2-{tag}",
                f"Nhan Vien Hai {tag}",
                f"001201{tag[:6]}".ljust(12, "2")[:12],
                "0907654321",
                f"emp2.{tag}@test.local",
                dept2_id,
                pos_id,
            ),
        )
        emp2_id = str(cur.fetchone()["id"])
        created_emp_ids.append(emp2_id)

        pwd_hash = hash_password("Secret@123")

        def make_user(email_prefix: str, role: str, dept_id: str | None = None, emp_id: str | None = None):
            cur.execute(
                """
                INSERT INTO users (email, password_hash, full_name, role, department_id, employee_id, is_active, must_change_password, token_version)
                VALUES (%s, %s, %s, %s, %s, %s, TRUE, FALSE, 1)
                RETURNING id, email, full_name, role, department_id, employee_id, token_version
                """,
                (f"{email_prefix}.{tag}@test.local", pwd_hash, f"User {email_prefix} {tag}", role, dept_id, emp_id),
            )
            u = cur.fetchone()
            created_user_ids.append(str(u["id"]))
            return u

        u_emp1 = make_user("emp1", "employee", dept1_id, emp1_id)
        u_hr = make_user("hr", "hr_admin", dept1_id, None)
        u_mgr1 = make_user("mgr1", "dept_manager", dept1_id, None)
        u_mgr2 = make_user("mgr2", "dept_manager", dept2_id, None)
        u_dir = make_user("dir", "director", None, None)
        conn.commit()

    def headers_for(u):
        return {"Authorization": f"Bearer {create_access_token(u)}"}

    ctx = {
        "tag": tag,
        "dept1_id": dept1_id,
        "dept2_id": dept2_id,
        "pos_id": pos_id,
        "emp1_id": emp1_id,
        "emp2_id": emp2_id,
        "u_emp1": u_emp1,
        "u_hr": u_hr,
        "u_mgr1": u_mgr1,
        "u_mgr2": u_mgr2,
        "u_dir": u_dir,
        "headers_for": headers_for,
        "extra_user_ids": created_user_ids,
        "extra_emp_ids": created_emp_ids,
        "extra_token_ids": created_token_ids,
    }

    try:
        yield ctx
    finally:
        with get_conn() as conn, conn.cursor() as cur:
            # Find any users or employees created during the test by tag
            cur.execute("SELECT id FROM users WHERE email LIKE %s", (f"%{tag}%",))
            for r in cur.fetchall():
                if str(r["id"]) not in created_user_ids:
                    created_user_ids.append(str(r["id"]))
            cur.execute("SELECT id FROM employees WHERE email LIKE %s", (f"%{tag}%",))
            for r in cur.fetchall():
                if str(r["id"]) not in created_emp_ids:
                    created_emp_ids.append(str(r["id"]))

            if created_emp_ids:
                cur.execute("DELETE FROM approval_requests WHERE target_employee_id = ANY(%s::uuid[])", (created_emp_ids,))
                cur.execute("DELETE FROM nda_tracking WHERE employee_id = ANY(%s::uuid[])", (created_emp_ids,))
                cur.execute("DELETE FROM checklist_items WHERE employee_id = ANY(%s::uuid[])", (created_emp_ids,))
                cur.execute("DELETE FROM contracts WHERE employee_id = ANY(%s::uuid[])", (created_emp_ids,))
                cur.execute("DELETE FROM career_movements WHERE employee_id = ANY(%s::uuid[])", (created_emp_ids,))
                cur.execute("DELETE FROM employment_periods WHERE employee_id = ANY(%s::uuid[])", (created_emp_ids,))

            if created_user_ids:
                cur.execute("DELETE FROM notifications WHERE user_id = ANY(%s::uuid[])", (created_user_ids,))
                cur.execute("DELETE FROM approval_requests WHERE created_by = ANY(%s::uuid[]) OR approved_by = ANY(%s::uuid[])", (created_user_ids, created_user_ids))

            cur.execute("DELETE FROM onboarding_submissions WHERE email LIKE %s", (f"%{tag}%",))
            cur.execute("DELETE FROM onboarding_tokens WHERE email LIKE %s", (f"%{tag}%",))
            cur.execute("DELETE FROM candidate_offers WHERE email LIKE %s", (f"%{tag}%",))
            if created_emp_ids:
                cur.execute("DELETE FROM users WHERE employee_id = ANY(%s::uuid[])", (created_emp_ids,))
                cur.execute("DELETE FROM employees WHERE id = ANY(%s::uuid[])", (created_emp_ids,))
            if created_user_ids:
                cur.execute("DELETE FROM users WHERE id = ANY(%s::uuid[])", (created_user_ids,))
            if created_pos_ids:
                cur.execute("DELETE FROM positions WHERE id = ANY(%s::uuid[])", (created_pos_ids,))
            if created_dept_ids:
                cur.execute("DELETE FROM departments WHERE id = ANY(%s::uuid[])", (created_dept_ids,))
            conn.commit()


# ============================================================================
# 1. KIỂM THỬ PHÂN QUYỀN ĐĂNG KÝ & TẠO/NÂNG QUYỀN TÀI KHOẢN
# ============================================================================

@pytest.mark.parametrize("bad_role", ["hr_admin", "director", "dept_manager"])
def test_unauthenticated_cannot_register_privileged_role(test_env, bad_role):
    tag = test_env["tag"]
    resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Attacker",
            "email": f"attacker.{bad_role}.{tag}@test.local",
            "password": "Password123!",
            "role": bad_role,
        },
    )
    assert resp.status_code == 403


def test_public_register_always_creates_employee_only(test_env, monkeypatch):
    monkeypatch.setattr(settings, "public_registration_enabled", True)
    tag = test_env["tag"]
    resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Public User",
            "email": f"pub.{tag}@test.local",
            "password": "Password123!",
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["user"]["role"] == "employee"
    assert data["user"]["employee_id"] is None


def test_only_admin_can_create_or_promote_users(test_env):
    tag = test_env["tag"]
    emp_headers = test_env["headers_for"](test_env["u_emp1"])
    hr_headers = test_env["headers_for"](test_env["u_hr"])
    dir_headers = test_env["headers_for"](test_env["u_dir"])

    # Unauthenticated -> 401
    r_unauth = client.post("/api/users", json={"email": f"x.{tag}@test.local", "full_name": "X", "role": "hr_admin"})
    assert r_unauth.status_code == 401

    # Employee -> 403
    r_emp = client.post("/api/users", headers=emp_headers, json={"email": f"x.{tag}@test.local", "full_name": "X", "role": "hr_admin"})
    assert r_emp.status_code == 403

    # HR Admin cannot create director -> 403
    r_hr_dir = client.post("/api/users", headers=hr_headers, json={"email": f"d.{tag}@test.local", "full_name": "D", "role": "director"})
    assert r_hr_dir.status_code == 403

    # HR Admin cannot promote employee to director -> 403
    r_hr_promote = client.patch(
        f"/api/users/{test_env['u_emp1']['id']}/role",
        headers=hr_headers,
        json={"role": "director"},
    )
    assert r_hr_promote.status_code == 403

    # Director can promote employee to hr_admin -> 200
    r_dir_promote = client.patch(
        f"/api/users/{test_env['u_emp1']['id']}/role",
        headers=dir_headers,
        json={"role": "hr_admin"},
    )
    assert r_dir_promote.status_code == 200
    assert r_dir_promote.json()["role"] == "hr_admin"


# ============================================================================
# 2. LOẠI BỎ MẬT KHẨU MẶC ĐỊNH "1" & ÉP ĐỔI MẬT KHẨU LẦN ĐẦU
# ============================================================================

def test_no_default_password_1_and_force_change_password(test_env):
    tag = test_env["tag"]
    hr_headers = test_env["headers_for"](test_env["u_hr"])
    target_email = f"newstaff.{tag}@test.local"

    old_demo = settings.demo_mode
    settings.demo_mode = False
    try:
        r_create = client.post(
            "/api/users",
            headers=hr_headers,
            json={"email": target_email, "full_name": "New Staff", "role": "employee"},
        )
        assert r_create.status_code == 200
        body = r_create.json()
        # In production mode, temporary_password must not be leaked in API response
        assert body["temporary_password"] is None
        new_user_id = body["user_id"]
    finally:
        settings.demo_mode = old_demo

    # Verify stored password hash is NOT "1" and must_change_password is TRUE
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT password_hash, must_change_password FROM users WHERE id = %s", (new_user_id,))
        row = cur.fetchone()
        assert row["must_change_password"] is True
        assert not verify_password("1", row["password_hash"])

        # Reset with a known temp password (still must_change_password=True)
        temp_pwd = "TempPass@987"
        cur.execute("UPDATE users SET password_hash = %s, must_change_password = TRUE WHERE id = %s", (hash_password(temp_pwd), new_user_id))
        conn.commit()

    # Login with temp password -> allowed, returns must_change_password=True
    r_login = client.post("/api/auth/login", json={"email": target_email, "password": temp_pwd})
    assert r_login.status_code == 200
    login_data = r_login.json()
    assert login_data["user"]["must_change_password"] is True
    assert "access_token" not in login_data
    temp_headers = {"Authorization": f"Bearer {r_login.cookies[settings.auth_cookie_name]}"}

    # Blocked from normal endpoints until password is changed
    r_blocked = client.get("/api/employees", headers=temp_headers)
    assert r_blocked.status_code == 403

    # Allowed to change password
    r_chg = client.post(
        "/api/auth/change-password",
        headers=temp_headers,
        json={"current_password": temp_pwd, "new_password": "MyNewStrongPassword@1"},
    )
    assert r_chg.status_code == 200
    assert "access_token" not in r_chg.json()
    new_token = r_chg.cookies[settings.auth_cookie_name]
    assert r_chg.json()["user"]["must_change_password"] is False

    # Old token invalidated after password change
    assert client.get("/api/employees", headers=temp_headers).status_code == 401
    # New token works
    assert client.get("/api/employees", headers={"Authorization": f"Bearer {new_token}"}).status_code == 200


# ============================================================================
# 3. KIỂM TRA HIỆU LỰC PHIÊN ĐĂNG NHẬP (KHÓA, ĐẶT LẠI MK, ĐỔI QUYỀN)
# ============================================================================

def test_session_invalidated_on_lock_reset_and_role_change(test_env):
    hr_headers = test_env["headers_for"](test_env["u_hr"])
    dir_headers = test_env["headers_for"](test_env["u_dir"])
    emp_id = str(test_env["u_emp1"]["id"])

    # 1) Lock account -> old token immediately rejected
    tok_before_lock = test_env["headers_for"](test_env["u_emp1"])
    assert client.get("/api/employees", headers=tok_before_lock).status_code == 200

    r_lock = client.patch(f"/api/users/{emp_id}/toggle-active", headers=hr_headers)
    assert r_lock.status_code == 200 and r_lock.json()["is_active"] is False
    assert client.get("/api/employees", headers=tok_before_lock).status_code == 401

    # Unlock account, login fresh
    r_unlock = client.patch(f"/api/users/{emp_id}/toggle-active", headers=hr_headers)
    assert r_unlock.status_code == 200 and r_unlock.json()["is_active"] is True
    r_login = client.post("/api/auth/login", json={"email": test_env["u_emp1"]["email"], "password": "Secret@123"})
    assert r_login.status_code == 200
    assert "access_token" not in r_login.json()
    tok_before_reset = {"Authorization": f"Bearer {r_login.cookies[settings.auth_cookie_name]}"}
    assert client.get("/api/employees", headers=tok_before_reset).status_code == 200

    # 2) Admin reset password -> old token immediately rejected
    r_reset = client.post(f"/api/users/{emp_id}/reset-password", headers=hr_headers, json={})
    assert r_reset.status_code == 200
    assert client.get("/api/employees", headers=tok_before_reset).status_code == 401

    # Set password back & clear must_change_password for role test
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "UPDATE users SET password_hash = %s, must_change_password = FALSE WHERE id = %s",
            (hash_password("Secret@123"), emp_id),
        )
        conn.commit()
    r_login2 = client.post("/api/auth/login", json={"email": test_env["u_emp1"]["email"], "password": "Secret@123"})
    tok_before_role = {"Authorization": f"Bearer {r_login2.cookies[settings.auth_cookie_name]}"}
    assert client.get("/api/employees", headers=tok_before_role).status_code == 200

    # 3) Role change -> old token immediately rejected
    r_role = client.patch(f"/api/users/{emp_id}/role", headers=dir_headers, json={"role": "dept_manager"})
    assert r_role.status_code == 200
    assert client.get("/api/employees", headers=tok_before_role).status_code == 401


# ============================================================================
# 4. KIỂM THỬ NGHIỆP VỤ & PHÂN QUYỀN DỮ LIỆU (HỒ SƠ, HỢP ĐỒNG, ONBOARDING, NGHỈ VIỆC)
# ============================================================================

def test_employee_profile_and_pii_authorization(test_env):
    emp1_h = test_env["headers_for"](test_env["u_emp1"])
    mgr1_h = test_env["headers_for"](test_env["u_mgr1"])
    hr_h = test_env["headers_for"](test_env["u_hr"])
    dir_h = test_env["headers_for"](test_env["u_dir"])
    emp1_id = test_env["emp1_id"]
    emp2_id = test_env["emp2_id"]

    # Employee can view own profile, CANNOT view another employee's profile
    assert client.get(f"/api/employees/{emp1_id}/detail", headers=emp1_h).status_code == 200
    assert client.get(f"/api/employees/{emp2_id}/detail", headers=emp1_h).status_code == 403

    # Dept manager 1 can see emp1 (same dept) but NOT emp2 (dept2)
    r_mgr_list = client.get("/api/employees", headers=mgr1_h)
    assert r_mgr_list.status_code == 200
    visible_ids = {row["id"] for row in r_mgr_list.json()}
    assert emp1_id in visible_ids
    assert emp2_id not in visible_ids
    assert client.get(f"/api/employees/{emp2_id}/detail", headers=mgr1_h).status_code == 404

    # Director sees unmasked national_id, HR Admin sees masked national_id
    d_detail = client.get(f"/api/employees/{emp1_id}/detail", headers=dir_h).json()
    h_detail = client.get(f"/api/employees/{emp1_id}/detail", headers=hr_h).json()
    assert "****" not in d_detail["employee"]["national_id_display"]
    assert "****" in h_detail["employee"]["national_id_display"]


def test_contract_creation_and_approval_rbac(test_env):
    emp1_h = test_env["headers_for"](test_env["u_emp1"])
    hr_h = test_env["headers_for"](test_env["u_hr"])
    mgr1_h = test_env["headers_for"](test_env["u_mgr1"])
    mgr2_h = test_env["headers_for"](test_env["u_mgr2"])
    dir_h = test_env["headers_for"](test_env["u_dir"])
    emp1_id = test_env["emp1_id"]
    pos_id = test_env["pos_id"]

    payload = {
        "employee_id": emp1_id,
        "contract_type": "fixed_term",
        "position_id": pos_id,
        "salary": 15000000,
        "valid_from": (date.today() + timedelta(days=1)).isoformat(),
        "valid_to": (date.today() + timedelta(days=365)).isoformat(),
        "reason": "Gia hạn hợp đồng định kỳ",
        "confirmation_hours": 48,
    }

    # Employee cannot create contract
    assert client.post("/api/contracts", headers=emp1_h, json=payload).status_code == 403
    assert client.post(
        "/api/contracts", headers=hr_h, json={**payload, "salary": 16000000}
    ).status_code == 403

    # HR Admin creates contract -> bắn về Nhân sự & Trưởng phòng xác nhận trước
    r_create = client.post("/api/contracts", headers=hr_h, json=payload)
    assert r_create.status_code == 200
    approval_id = r_create.json()["approval_request_id"]
    contract_id = r_create.json()["contract_id"]
    assert r_create.json()["required_approver_role"] == "emp_and_manager"
    assert r_create.json()["confirmation_deadline"] is not None

    # HR Admin cannot self-approve (Segregation of Duties -> 403)
    assert client.post(f"/api/approvals/{approval_id}/decide", headers=hr_h, json={"decision": "approved"}).status_code == 403

    # Director cannot bypass Employee & Dept Manager confirmation -> 400
    assert client.post(f"/api/approvals/{approval_id}/decide", headers=dir_h, json={"decision": "approved"}).status_code == 400

    # Dept Manager of dept2 cannot confirm dept1's contract -> 403
    assert client.post(
        f"/api/contracts/{contract_id}/confirm-review",
        headers=mgr2_h,
        json={"action": "confirm", "confirm_salary": True},
    ).status_code == 403

    # Employee sends reverse feedback when info is wrong
    r_fb = client.post(
        f"/api/contracts/{contract_id}/confirm-review",
        headers=emp1_h,
        json={"action": "feedback", "feedback_note": "Sai thông tin hợp đồng, cần kiểm tra lại"},
    )
    assert r_fb.status_code == 200
    assert r_fb.json()["status"] == "feedback_requested"

    # HR cannot change salary while revising; a manager must propose a new one.
    assert client.patch(
        f"/api/contracts/{contract_id}/revise",
        headers=hr_h,
        json={**payload, "salary": 16500000, "reason": "Đổi lương"},
    ).status_code == 403

    # HR revises non-salary information and resends it.
    r_rev = client.patch(
        f"/api/contracts/{contract_id}/revise",
        headers=hr_h,
        json={**payload, "reason": "Đã điều chỉnh thông tin theo phản hồi"},
    )
    assert r_rev.status_code == 200

    # Confirm without salary checkbox -> 400
    assert client.post(
        f"/api/contracts/{contract_id}/confirm-review",
        headers=emp1_h,
        json={"action": "confirm", "confirm_salary": False},
    ).status_code == 400

    # Employee confirms info & salary -> waiting for Dept Manager
    r_emp_ok = client.post(
        f"/api/contracts/{contract_id}/confirm-review",
        headers=emp1_h,
        json={"action": "confirm", "confirm_salary": True},
    )
    assert r_emp_ok.status_code == 200
    assert r_emp_ok.json()["status"] == "waiting_other_party"

    # Dept Manager of dept1 confirms -> automatically forwarded to Director
    r_mgr_ok = client.post(
        f"/api/contracts/{contract_id}/confirm-review",
        headers=mgr1_h,
        json={"action": "confirm", "confirm_salary": True},
    )
    assert r_mgr_ok.status_code == 200
    assert r_mgr_ok.json()["status"] == "forwarded_to_director"

    # Director approves final step -> contract becomes active for Employee to receive & sign
    r_approve = client.post(f"/api/approvals/{approval_id}/decide", headers=dir_h, json={"decision": "approved"})
    assert r_approve.status_code == 200
    assert r_approve.json()["status"] == "approved"

    # Requirement 4: Decline sign without reason -> 400; with reason -> 200
    assert client.post(f"/api/contracts/{contract_id}/decline-sign", headers=emp1_h, json={"reason": "   "}).status_code == 400
    r_dec = client.post(
        f"/api/contracts/{contract_id}/decline-sign",
        headers=emp1_h,
        json={"reason": "Cần trao đổi thêm về điều khoản phụ cấp"},
    )
    assert r_dec.status_code == 200
    assert r_dec.json()["status"] == "sign_declined"


def test_salary_proposal_director_decision_hr_read_only(test_env):
    """Trưởng phòng đề xuất, Giám đốc duyệt, HR chỉ xem kết quả."""
    hr_h = test_env["headers_for"](test_env["u_hr"])
    mgr1_h = test_env["headers_for"](test_env["u_mgr1"])
    mgr2_h = test_env["headers_for"](test_env["u_mgr2"])
    dir_h = test_env["headers_for"](test_env["u_dir"])
    emp1_id = test_env["emp1_id"]

    # Dept Manager of dept2 cannot propose salary for dept1 employee
    assert client.post(
        "/api/movements/salary-proposal",
        headers=mgr2_h,
        json={
            "employee_id": emp1_id,
            "proposed_salary": 22000000,
            "effective_date": (date.today() + timedelta(days=5)).isoformat(),
            "reason": "Tăng lương vượt KPI",
        },
    ).status_code == 403

    # Step 1: Dept Manager of dept1 proposes salary -> routed to Director
    r_prop = client.post(
        "/api/movements/salary-proposal",
        headers=mgr1_h,
        json={
            "employee_id": emp1_id,
            "proposed_salary": 22000000,
            "effective_date": (date.today() + timedelta(days=5)).isoformat(),
            "new_level_name": "Senior",
            "reason": "Hoàn thành xuất sắc KPI Quý",
        },
    )
    assert r_prop.status_code == 200
    req_id = r_prop.json()["approval_request_id"]
    assert r_prop.json()["required_approver_role"] == "director"
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT payload_json FROM approval_requests WHERE id = %s", (req_id,))
        assert float(cur.fetchone()["payload_json"]["old_salary"]) == 15000000

    # HR cannot approve before Director approves
    assert client.post(f"/api/approvals/{req_id}/decide", headers=hr_h, json={"decision": "approved"}).status_code == 403

    # Step 2: Director approves and finalizes the salary
    r_dir = client.post(f"/api/approvals/{req_id}/decide", headers=dir_h, json={"decision": "approved"})
    assert r_dir.status_code == 200
    assert r_dir.json()["status"] == "approved"

    # HR can see the completed proposal but cannot decide it
    r_list = client.get("/api/approvals", headers=hr_h)
    assert any(str(item["id"]) == req_id and item["status"] == "approved" for item in r_list.json())
    r_hr = client.post(f"/api/approvals/{req_id}/decide", headers=hr_h, json={"decision": "approved"})
    assert r_hr.status_code in (400, 403)


def test_rehire_salary_is_proposed_by_manager_not_hr(test_env):
    emp_id = test_env["emp1_id"]
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("UPDATE employees SET current_status = 'resigned' WHERE id = %s", (emp_id,))
        conn.commit()

    payload = {
        "employee_id": emp_id,
        "hire_date": (date.today() + timedelta(days=7)).isoformat(),
        "department_id": test_env["dept1_id"],
        "position_id": test_env["pos_id"],
        "level_name": "Senior",
        "salary": 23000000,
        "reason": "Tái tuyển dụng theo nhu cầu phòng ban",
    }
    headers_for = test_env["headers_for"]
    assert client.post("/api/offboarding/rehire", headers=headers_for(test_env["u_hr"]), json=payload).status_code == 403
    assert client.post("/api/offboarding/rehire", headers=headers_for(test_env["u_mgr2"]), json=payload).status_code == 403
    proposal = client.post("/api/offboarding/rehire", headers=headers_for(test_env["u_mgr1"]), json=payload)
    assert proposal.status_code == 200
    req_id = proposal.json()["approval_request_id"]
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT payload_json, required_approver_role FROM approval_requests WHERE id = %s", (req_id,))
        request = cur.fetchone()
    assert request["required_approver_role"] == "director"
    assert float(request["payload_json"]["salary"]) == 23000000


def test_legal_rulebook_preserves_old_history_immutably(test_env):
    """Requirement 3: Thay đổi bộ luật khi đồng ý phải lưu lại hết vết cũ, không được xóa."""
    hr_h = test_env["headers_for"](test_env["u_hr"])
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO legal_change_proposals (
                source_code, detected_title, affected_article,
                current_rule_summary, proposed_new_rule, ai_analysis, severity, status
            )
            VALUES (%s, %s, %s, %s, %s, %s, 'high', 'pending')
            RETURNING id
            """,
            (
                "TEST/2026/ND-CP",
                "Nghị định kiểm thử lưu vết bộ luật",
                "Điều 26 - Kiểm thử lưu vết",
                "Quy tắc cũ: Mức sàn cũ 4.680.000 VNĐ",
                "Quy tắc mới: Mức sàn mới 4.960.000 VNĐ",
                "Phân tích AI kiểm thử",
            ),
        )
        prop_id = str(cur.fetchone()["id"])
        conn.commit()

    r_apply = client.post(
        "/api/legal/watchdog/apply-proposal",
        headers=hr_h,
        json={"proposal_id": prop_id, "action": "apply"},
    )
    assert r_apply.status_code == 200
    rev_id = r_apply.json()["revision_id"]

    # Verify status API returns preserved revision with BOTH old and new rule text
    r_status = client.get("/api/legal/watchdog/status", headers=hr_h)
    assert r_status.status_code == 200
    revs = r_status.json()["revisions"]
    matched = next((x for x in revs if str(x["id"]) == rev_id), None)
    assert matched is not None
    assert "4.680.000" in matched["previous_rule_text"]
    assert "4.960.000" in matched["new_rule_text"]

    # Verify DB trigger blocks deleting the preserved revision!
    with get_conn() as conn, conn.cursor() as cur:
        with pytest.raises(Exception):
            cur.execute("DELETE FROM legal_rulebook_revisions WHERE id = %s", (rev_id,))
        conn.rollback()
        # Clean up test proposal only (revisions remain immutable by design)
        cur.execute("DELETE FROM legal_change_proposals WHERE id = %s", (prop_id,))
        conn.commit()


def test_magic_link_onboarding_flow(test_env):
    tag = test_env["tag"]
    emp1_h = test_env["headers_for"](test_env["u_emp1"])
    hr_h = test_env["headers_for"](test_env["u_hr"])
    mgr_h = test_env["headers_for"](test_env["u_mgr1"])
    dir_h = test_env["headers_for"](test_env["u_dir"])
    cand_email = f"candidate.{tag}@test.local"

    offer_payload = {
        "full_name": f"Ung Vien {tag}", "email": cand_email,
        "department_id": test_env["dept1_id"], "position_id": test_env["pos_id"],
        "proposed_salary": 12000000, "reason": "Nhu cầu tuyển mới của phòng ban",
    }
    assert client.post("/api/onboarding/offers", headers=emp1_h, json=offer_payload).status_code == 403
    assert client.post("/api/onboarding/offers", headers=hr_h, json=offer_payload).status_code == 403
    assert client.post("/api/onboarding/magic-link", headers=dir_h).status_code == 410
    r_offer = client.post("/api/onboarding/offers", headers=mgr_h, json=offer_payload)
    assert r_offer.status_code == 200
    offer_id = r_offer.json()["id"]
    assert client.get("/api/onboarding/offers", headers=hr_h).status_code == 403
    r_ml = client.post(f"/api/onboarding/offers/{offer_id}/decide", headers=dir_h, json={"decision": "approved"})
    assert r_ml.status_code == 200
    raw_token = r_ml.json()["magic_link"].rsplit("/", 1)[-1]

    # Verify magic link
    r_verify = client.get(f"/api/onboarding/verify/{raw_token}")
    assert r_verify.status_code == 200
    assert r_verify.json()["email"] == cand_email

    # Submit onboarding
    submit_payload = {
        "full_name": f"Ung Vien {tag}",
        "national_id": f"001200{str(uuid.uuid4().int)[:6].zfill(6)}",
        "dob": "2000-05-15",
        "gender": "Nam",
        "phone": "0912345678",
        "email": cand_email,
        "extraction_source": "manual",
    }
    r_sub = client.post(f"/api/onboarding/submit/{raw_token}", json=submit_payload)
    assert r_sub.status_code == 200
    sub_id = r_sub.json()["submission_id"]

    # Reusing one-time magic link must fail
    assert client.get(f"/api/onboarding/verify/{raw_token}").status_code == 400
    assert client.post(f"/api/onboarding/submit/{raw_token}", json=submit_payload).status_code == 400

    # HR returns incomplete paperwork; the candidate can use the newly issued link.
    r_reject = client.post(
        f"/api/onboarding/submissions/{sub_id}/reject", headers=hr_h,
        json={"reject_reason": "Cần bổ sung giấy tờ", "reissue_magic_link": True},
    )
    assert r_reject.status_code == 200
    raw_token = r_reject.json()["reissued_magic_link"].rsplit("/", 1)[-1]
    assert client.get(f"/api/onboarding/verify/{raw_token}").status_code == 200
    r_resubmit = client.post(f"/api/onboarding/submit/{raw_token}", json=submit_payload)
    assert r_resubmit.status_code == 200
    sub_id = r_resubmit.json()["submission_id"]
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("UPDATE onboarding_tokens SET proposed_salary=99000000 WHERE id=(SELECT token_id FROM onboarding_submissions WHERE id=%s)", (sub_id,))
        conn.commit()
    hr_submissions = client.get("/api/onboarding/submissions", headers=hr_h).json()
    assert float(next(s for s in hr_submissions if str(s["id"]) == sub_id)["proposed_salary"]) == 12000000

    # HR Admin approves submission -> creates employee, probation contract, and user with random password != "1"
    r_app = client.post(f"/api/onboarding/submissions/{sub_id}/approve", headers=hr_h)
    assert r_app.status_code == 200
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT salary FROM contracts WHERE contract_code = %s", (r_app.json()["contract_code"],))
        assert float(cur.fetchone()["salary"]) == 12000000
        cur.execute("SELECT password_hash, must_change_password FROM users WHERE email = %s", (cand_email,))
        u = cur.fetchone()
        assert u is not None
        assert u["must_change_password"] is True
        assert not verify_password("1", u["password_hash"])


def test_candidate_offer_return_and_resubmit(test_env):
    headers_for = test_env["headers_for"]
    mgr_h = headers_for(test_env["u_mgr1"])
    other_mgr_h = headers_for(test_env["u_mgr2"])
    dir_h = headers_for(test_env["u_dir"])
    hr_h = headers_for(test_env["u_hr"])
    payload = {
        "full_name": "Ứng viên kiểm thử",
        "email": f"offer.{test_env['tag']}@test.local",
        "department_id": test_env["dept1_id"],
        "position_id": test_env["pos_id"],
        "proposed_salary": 11000000,
        "reason": "Bổ sung nhân sự",
    }
    assert client.post("/api/onboarding/offers", headers=other_mgr_h, json=payload).status_code == 403
    created = client.post("/api/onboarding/offers", headers=mgr_h, json=payload)
    assert created.status_code == 200
    offer_id = created.json()["id"]
    assert client.post("/api/onboarding/offers", headers=mgr_h, json=payload).status_code == 409
    assert client.post(f"/api/onboarding/offers/{offer_id}/decide", headers=hr_h, json={"decision": "approved"}).status_code == 403
    returned = client.post(f"/api/onboarding/offers/{offer_id}/decide", headers=dir_h,
                           json={"decision": "returned", "feedback_note": "Điều chỉnh mức lương"})
    assert returned.status_code == 200
    revised = {**payload, "proposed_salary": 12000000, "reason": "Điều chỉnh theo phản hồi"}
    assert client.put(f"/api/onboarding/offers/{offer_id}", headers=other_mgr_h, json=revised).status_code == 403
    assert client.put(f"/api/onboarding/offers/{offer_id}", headers=mgr_h, json=revised).status_code == 200
    approved = client.post(f"/api/onboarding/offers/{offer_id}/decide", headers=dir_h, json={"decision": "approved"})
    assert approved.status_code == 200
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT o.proposed_salary AS offer_salary, t.proposed_salary AS link_salary FROM candidate_offers o JOIN onboarding_tokens t ON t.offer_id=o.id WHERE o.id=%s", (offer_id,))
        amounts = cur.fetchone()
    assert float(amounts["offer_salary"]) == float(amounts["link_salary"]) == 12000000


def test_offboarding_flow_and_authorization(test_env):
    emp1_h = test_env["headers_for"](test_env["u_emp1"])
    hr_h = test_env["headers_for"](test_env["u_hr"])
    mgr1_h = test_env["headers_for"](test_env["u_mgr1"])
    emp1_id = test_env["emp1_id"]
    emp2_id = test_env["emp2_id"]

    # Employee cannot submit resignation for another employee
    r_other = client.post(
        "/api/offboarding/employee-request",
        headers=emp1_h,
        json={
            "employee_id": emp2_id,
            "proposed_leave_date": (date.today() + timedelta(days=35)).isoformat(),
            "leave_reason": "Xin nghỉ giúp người khác",
        },
    )
    assert r_other.status_code == 403

    # Employee submits own resignation request -> creates checklist
    r_self = client.post(
        "/api/offboarding/employee-request",
        headers=emp1_h,
        json={
            "employee_id": emp1_id,
            "proposed_leave_date": (date.today() + timedelta(days=35)).isoformat(),
            "leave_reason": "Chuyển công tác cá nhân",
        },
    )
    assert r_self.status_code == 200

    # Complete checklist items as HR Admin
    detail = client.get(f"/api/employees/{emp1_id}/detail", headers=hr_h).json()
    for item in detail["checklist"]:
        r_chk = client.patch(
            f"/api/offboarding/checklist/{item['id']}?is_completed=true",
            headers=hr_h,
        )
        assert r_chk.status_code == 200

    # HR submits offboarding approval
    r_sub = client.post(
        "/api/offboarding/submit-approval",
        headers=hr_h,
        json={
            "employee_id": emp1_id,
            "leave_date": (date.today() + timedelta(days=35)).isoformat(),
            "leave_type": "voluntary",
            "leave_reason": "Chuyển công tác cá nhân",
            "nda_months": 12,
        },
    )
    assert r_sub.status_code == 200
    approval_id = r_sub.json()["approval_request_id"]

    # Dept Manager approves offboarding -> employee becomes resigned & account locked (token invalidated)
    r_dec = client.post(f"/api/approvals/{approval_id}/decide", headers=mgr1_h, json={"decision": "approved"})
    assert r_dec.status_code == 200
    assert client.get("/api/employees", headers=emp1_h).status_code == 401
