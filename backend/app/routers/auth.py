import re
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel
from app.config import settings
from app.db import get_conn, write_audit_log
from app.security import (
    create_access_token,
    generate_temporary_password,
    get_current_user,
    hash_password,
    require_roles,
    set_auth_cookie,
    clear_auth_cookie,
    verify_password,
)
from app.services.email_service import send_system_email

router = APIRouter(prefix="/api", tags=["auth-users"])

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class LoginRequest(BaseModel):
    email: str
    password: str


class RegisterRequest(BaseModel):
    full_name: str
    email: str
    password: str
    role: str = "employee"


def _build_auth_response(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "user": {
            "id": str(user["id"]),
            "email": user["email"],
            "full_name": user["full_name"],
            "role": user["role"],
            "department_id": str(user["department_id"]) if user.get("department_id") else None,
            "employee_id": str(user["employee_id"]) if user.get("employee_id") else None,
            "must_change_password": bool(user.get("must_change_password", False)),
        },
    }


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class CreateUserRequest(BaseModel):
    email: str
    full_name: str
    role: str  # employee | hr_admin | dept_manager | director
    password: str | None = None
    department_id: str | None = None
    employee_id: str | None = None


class ResetPasswordRequest(BaseModel):
    new_password: str | None = None


class UpdateUserRoleRequest(BaseModel):
    role: str
    department_id: str | None = None


@router.post("/auth/login")
def login(body: LoginRequest, response: Response):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, email, password_hash, full_name, role, department_id, employee_id,
                   COALESCE(is_active, TRUE) AS is_active,
                   COALESCE(must_change_password, FALSE) AS must_change_password,
                   COALESCE(token_version, 1) AS token_version
            FROM users
            WHERE email = %s
            """,
            (body.email.strip().lower(),),
        )
        user = cur.fetchone()
        if not user or not verify_password(body.password, user["password_hash"]):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email hoặc mật khẩu không chính xác.")
        if not user["is_active"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Tài khoản này đã bị khóa do ngừng công tác hoặc theo quyết định quản trị.",
            )

        cur.execute("UPDATE users SET last_login_at = NOW() WHERE id = %s", (user["id"],))
        token = create_access_token(user)
        write_audit_log(cur, str(user["id"]), user["role"], "USER_LOGIN", "user", str(user["id"]), {"email": user["email"]})
        conn.commit()
        set_auth_cookie(response, token)
        return _build_auth_response(user)


@router.get("/auth/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)):
    return {
        "id": user["sub"],
        "email": user["email"],
        "full_name": user["full_name"],
        "role": user["role"],
        "department_id": user.get("department_id"),
        "employee_id": user.get("employee_id"),
        "must_change_password": bool(user.get("must_change_password", False)),
    }


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterRequest, response: Response):
    if not settings.public_registration_enabled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Đăng ký công khai đang tắt. Vui lòng nhận lời mời từ bộ phận Nhân sự.")
    full_name = body.full_name.strip()
    email_clean = body.email.strip().lower()
    password = body.password

    if body.role and body.role != "employee":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Không được phép tự đăng ký với vai trò quản trị. Tài khoản tự đăng ký chỉ có quyền nhân viên.",
        )
    role = "employee"

    if len(full_name) < 2:
        raise HTTPException(status_code=400, detail="Vui lòng nhập họ và tên hợp lệ (ít nhất 2 ký tự).")
    if not EMAIL_REGEX.match(email_clean):
        raise HTTPException(status_code=400, detail="Địa chỉ email không hợp lệ.")
    if len(password) < 6:
        raise HTTPException(status_code=400, detail="Mật khẩu phải có ít nhất 6 ký tự.")

    pwd_hash = hash_password(password)
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT 1 FROM users WHERE LOWER(email) = %s", (email_clean,))
        if cur.fetchone():
            raise HTTPException(
                status_code=400,
                detail="Tài khoản với email này đã tồn tại trên hệ thống. Vui lòng chuyển sang tab Đăng nhập.",
            )

        # A public email address alone cannot prove ownership of an employee record.
        employee_id = None
        department_id = None

        cur.execute(
            """
            INSERT INTO users (email, password_hash, full_name, role, department_id, employee_id, is_active, must_change_password, token_version, last_login_at)
            VALUES (%s, %s, %s, %s, %s, %s, TRUE, FALSE, 1, NOW())
            RETURNING id, email, full_name, role, department_id, employee_id, must_change_password, token_version
            """,
            (email_clean, pwd_hash, full_name, role, department_id, employee_id),
        )
        new_user = cur.fetchone()
        token = create_access_token(new_user)
        write_audit_log(
            cur,
            str(new_user["id"]),
            new_user["role"],
            "USER_REGISTER",
            "user",
            str(new_user["id"]),
            {"email": email_clean, "role": role},
        )
        conn.commit()
        set_auth_cookie(response, token)
        return _build_auth_response(new_user)


@router.post("/auth/change-password")
def change_own_password(body: ChangePasswordRequest, response: Response, user: dict[str, Any] = Depends(get_current_user)):
    if not body.current_password:
        raise HTTPException(status_code=400, detail="Vui lòng nhập mật khẩu hiện tại của bạn.")
    new_pwd = (body.new_password or "").strip()
    if len(new_pwd) < 6:
        raise HTTPException(status_code=400, detail="Mật khẩu mới phải có ít nhất 6 ký tự.")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id, email, password_hash FROM users WHERE id = %s", (user["sub"],))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản người dùng hiện tại.")
        if not verify_password(body.current_password, row["password_hash"]):
            raise HTTPException(status_code=400, detail="Sai mật khẩu hiện tại! Vui lòng kiểm tra và nhập lại đúng mật khẩu đang dùng.")
        if new_pwd == body.current_password:
            raise HTTPException(status_code=400, detail="Mật khẩu mới đang trùng với mật khẩu hiện tại. Vui lòng nhập mật khẩu khác.")
        new_hash = hash_password(new_pwd)
        cur.execute(
            """
            UPDATE users
            SET password_hash = %s, must_change_password = FALSE, token_version = COALESCE(token_version, 1) + 1
            WHERE id = %s
            RETURNING id, email, full_name, role, department_id, employee_id, must_change_password, token_version
            """,
            (new_hash, user["sub"]),
        )
        updated_user = cur.fetchone()
        new_token = create_access_token(updated_user)
        write_audit_log(cur, user["sub"], user["role"], "CHANGE_PASSWORD", "user", user["sub"], {"email": row["email"]})
        conn.commit()
        set_auth_cookie(response, new_token)
        return {
            "status": "ok",
            "message": "Đã đổi mật khẩu cá nhân thành công!",
            "user": _build_auth_response(updated_user)["user"],
        }


@router.post("/auth/logout")
def logout(response: Response):
    clear_auth_cookie(response)
    return {"status": "ok"}


@router.get("/auth/demo-accounts")
def get_demo_accounts():
    if not settings.demo_mode:
        return {"enabled": False, "accounts": []}
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT email, full_name, role FROM users WHERE COALESCE(is_active, TRUE) = TRUE ORDER BY role")
        return {"enabled": True, "accounts": cur.fetchall()}


@router.get("/users")
def list_system_users(user: dict[str, Any] = Depends(require_roles("hr_admin", "director"))):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT u.id, u.email, u.full_name, u.role, u.department_id, u.employee_id,
                   COALESCE(u.is_active, TRUE) AS is_active,
                   COALESCE(u.must_change_password, FALSE) AS must_change_password,
                   u.last_login_at, u.created_at,
                   d.name AS department_name, e.employee_code
            FROM users u
            LEFT JOIN departments d ON d.id = u.department_id
            LEFT JOIN employees e ON e.id = u.employee_id
            ORDER BY u.created_at DESC
            """
        )
        return cur.fetchall()


@router.post("/users")
def create_system_user(body: CreateUserRequest, user: dict[str, Any] = Depends(require_roles("hr_admin", "director"))):
    if body.role not in ("employee", "hr_admin", "dept_manager", "director"):
        raise HTTPException(status_code=400, detail="Vai trò phân quyền không hợp lệ.")
    if body.role == "director" and user["role"] != "director":
        raise HTTPException(status_code=403, detail="Chỉ Ban Giám đốc mới được cấp tài khoản quyền Ban Giám đốc.")

    email_clean = body.email.strip().lower()
    if body.password and body.password.strip():
        raw_pwd = body.password.strip()
        if len(raw_pwd) < 6:
            raise HTTPException(status_code=400, detail="Mật khẩu khởi tạo phải có ít nhất 6 ký tự.")
    else:
        raw_pwd = generate_temporary_password()
    pwd_hash = hash_password(raw_pwd)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT 1 FROM users WHERE email = %s", (email_clean,))
        if cur.fetchone():
            raise HTTPException(status_code=400, detail=f"Email {email_clean} đã được cấp tài khoản trước đó.")

        cur.execute(
            """
            INSERT INTO users (email, password_hash, full_name, role, department_id, employee_id, is_active, must_change_password, token_version)
            VALUES (%s, %s, %s, %s, %s, %s, TRUE, TRUE, 1)
            RETURNING id
            """,
            (
                email_clean,
                pwd_hash,
                body.full_name.strip(),
                body.role,
                body.department_id or None,
                body.employee_id or None,
            ),
        )
        created = cur.fetchone()
        write_audit_log(
            cur, user["sub"], user["role"], "CREATE_USER_ACCOUNT", "user", str(created["id"]),
            {"email": email_clean, "required_role": body.role},
        )
        conn.commit()

    email_status = send_system_email(
        email_clean,
        "[GTS Việt Nam] Thông tin tài khoản nội bộ TalentFlow AI",
        f"<p>Xin chào <b>{body.full_name.strip()}</b>,</p><p>Tài khoản của bạn đã được khởi tạo với mật khẩu tạm thời: <code>{raw_pwd}</code>. Vui lòng đăng nhập và đổi mật khẩu ngay ở lần đầu.</p>",
    )
    return {
        "user_id": str(created["id"]),
        "email": email_clean,
        "temporary_password": raw_pwd if settings.demo_mode else None,
        "email_status": email_status,
        "message": f"Đã cấp tài khoản mới cho {email_clean}. Mật khẩu tạm thời đã được gửi qua kênh email.",
    }


@router.post("/users/{target_user_id}/reset-password")
def admin_reset_password(
    target_user_id: str,
    body: ResetPasswordRequest,
    user: dict[str, Any] = Depends(require_roles("hr_admin", "director")),
):
    if body.new_password and body.new_password.strip():
        raw_pwd = body.new_password.strip()
        if len(raw_pwd) < 6:
            raise HTTPException(status_code=400, detail="Mật khẩu đặt lại phải có ít nhất 6 ký tự.")
    else:
        raw_pwd = generate_temporary_password()
    pwd_hash = hash_password(raw_pwd)
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT email, role, full_name FROM users WHERE id = %s", (target_user_id,))
        target = cur.fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if target["role"] == "director" and user["role"] != "director":
            raise HTTPException(status_code=403, detail="Không đủ thẩm quyền đặt lại mật khẩu của Ban Giám đốc.")
        cur.execute(
            """
            UPDATE users
            SET password_hash = %s, must_change_password = TRUE, token_version = COALESCE(token_version, 1) + 1
            WHERE id = %s
            """,
            (pwd_hash, target_user_id),
        )
        write_audit_log(cur, user["sub"], user["role"], "RESET_USER_PASSWORD", "user", target_user_id, {"email": target["email"]})
        conn.commit()

    email_status = send_system_email(
        target["email"],
        "[GTS Việt Nam] Đặt lại mật khẩu tạm thời TalentFlow AI",
        f"<p>Xin chào <b>{target['full_name']}</b>,</p><p>Mật khẩu tạm thời mới của bạn là: <code>{raw_pwd}</code>. Phiên đăng nhập cũ đã bị vô hiệu hóa; vui lòng đăng nhập lại và đổi mật khẩu ngay.</p>",
    )
    return {
        "email": target["email"],
        "temporary_password": raw_pwd if settings.demo_mode else None,
        "email_status": email_status,
        "message": "Đã cấp lại mật khẩu tạm thời và vô hiệu hóa phiên đăng nhập cũ.",
    }


@router.patch("/users/{target_user_id}/role")
def update_user_role(
    target_user_id: str,
    body: UpdateUserRoleRequest,
    user: dict[str, Any] = Depends(require_roles("hr_admin", "director")),
):
    if body.role not in ("employee", "hr_admin", "dept_manager", "director"):
        raise HTTPException(status_code=400, detail="Vai trò phân quyền không hợp lệ.")
    if target_user_id == user["sub"]:
        raise HTTPException(status_code=400, detail="Không thể tự thay đổi vai trò của chính mình.")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT email, role, department_id FROM users WHERE id = %s", (target_user_id,))
        target = cur.fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if (target["role"] == "director" or body.role == "director") and user["role"] != "director":
            raise HTTPException(status_code=403, detail="Chỉ Ban Giám đốc mới được nâng hoặc thay đổi quyền Ban Giám đốc.")
        next_dept = body.department_id if body.department_id is not None else target["department_id"]
        cur.execute(
            """
            UPDATE users
            SET role = %s, department_id = %s, token_version = COALESCE(token_version, 1) + 1
            WHERE id = %s
            """,
            (body.role, next_dept, target_user_id),
        )
        write_audit_log(
            cur,
            user["sub"],
            user["role"],
            "CHANGE_USER_ROLE",
            "user",
            target_user_id,
            {"email": target["email"], "old_role": target["role"], "new_role": body.role},
        )
        conn.commit()
        return {"user_id": target_user_id, "role": body.role, "message": "Đã cập nhật vai trò và vô hiệu hóa phiên đăng nhập cũ."}


@router.patch("/users/{target_user_id}/toggle-active")
def toggle_user_active(target_user_id: str, user: dict[str, Any] = Depends(require_roles("hr_admin", "director"))):
    if target_user_id == user["sub"]:
        raise HTTPException(status_code=400, detail="Không thể tự khóa tài khoản đang đăng nhập của chính mình.")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT email, role, COALESCE(is_active, TRUE) AS is_active FROM users WHERE id = %s", (target_user_id,))
        target = cur.fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if target["role"] == "director" and user["role"] != "director":
            raise HTTPException(status_code=403, detail="Chỉ Ban Giám đốc mới được thay đổi trạng thái tài khoản Giám đốc.")
        next_state = not bool(target["is_active"])
        cur.execute(
            "UPDATE users SET is_active = %s, token_version = COALESCE(token_version, 1) + 1 WHERE id = %s",
            (next_state, target_user_id),
        )
        write_audit_log(
            cur, user["sub"], user["role"], "TOGGLE_USER_ACTIVE", "user", target_user_id,
            {"email": target["email"], "note": "Mở khóa tài khoản" if next_state else "Khóa tài khoản"},
        )
        conn.commit()
        return {"user_id": target_user_id, "is_active": next_state}
