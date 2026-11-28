import secrets
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from app.config import settings
from app.db import get_conn, write_audit_log
from app.security import create_access_token, get_current_user, hash_password, require_roles, verify_password

router = APIRouter(prefix="/api", tags=["auth-users"])


class LoginRequest(BaseModel):
    email: str
    password: str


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


@router.post("/auth/login")
def login(body: LoginRequest):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, email, password_hash, full_name, role, department_id, employee_id,
                   COALESCE(is_active, TRUE) AS is_active,
                   COALESCE(must_change_password, FALSE) AS must_change_password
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
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": {
                "id": str(user["id"]),
                "email": user["email"],
                "full_name": user["full_name"],
                "role": user["role"],
                "department_id": str(user["department_id"]) if user["department_id"] else None,
                "employee_id": str(user["employee_id"]) if user["employee_id"] else None,
                "must_change_password": bool(user["must_change_password"]),
            },
        }


@router.post("/auth/change-password")
def change_own_password(body: ChangePasswordRequest, user: dict[str, Any] = Depends(get_current_user)):
    if not body.current_password:
        raise HTTPException(status_code=400, detail="Vui lòng nhập mật khẩu hiện tại của bạn.")
    if not body.new_password or not body.new_password.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập mật khẩu mới (không được để trống).")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id, email, password_hash FROM users WHERE id = %s", (user["sub"],))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản người dùng hiện tại.")
        if not verify_password(body.current_password, row["password_hash"]):
            raise HTTPException(status_code=400, detail="Sai mật khẩu hiện tại! Vui lòng kiểm tra và nhập lại đúng mật khẩu đang dùng.")
        if body.new_password.strip() == body.current_password:
            raise HTTPException(status_code=400, detail="Mật khẩu mới đang trùng với mật khẩu hiện tại. Vui lòng nhập mật khẩu khác.")
        new_hash = hash_password(body.new_password.strip())
        cur.execute(
            "UPDATE users SET password_hash = %s, must_change_password = FALSE WHERE id = %s",
            (new_hash, user["sub"]),
        )
        write_audit_log(cur, user["sub"], user["role"], "CHANGE_PASSWORD", "user", user["sub"], {"email": row["email"]})
        conn.commit()
        return {"status": "ok", "message": "Đã đổi mật khẩu cá nhân thành công!"}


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
    raw_pwd = (body.password or "").strip() or "1"
    pwd_hash = hash_password(raw_pwd)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT 1 FROM users WHERE email = %s", (email_clean,))
        if cur.fetchone():
            raise HTTPException(status_code=400, detail=f"Email {email_clean} đã được cấp tài khoản trước đó.")

        cur.execute(
            """
            INSERT INTO users (email, password_hash, full_name, role, department_id, employee_id, is_active, must_change_password)
            VALUES (%s, %s, %s, %s, %s, %s, TRUE, TRUE)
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
        return {
            "user_id": str(created["id"]),
            "email": email_clean,
            "temporary_password": raw_pwd,
            "message": f"Đã cấp tài khoản mới cho {email_clean}.",
        }


@router.post("/users/{target_user_id}/reset-password")
def admin_reset_password(
    target_user_id: str,
    body: ResetPasswordRequest,
    user: dict[str, Any] = Depends(require_roles("hr_admin", "director")),
):
    raw_pwd = (body.new_password or "").strip() or "1"
    pwd_hash = hash_password(raw_pwd)
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT email, role FROM users WHERE id = %s", (target_user_id,))
        target = cur.fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if target["role"] == "director" and user["role"] != "director":
            raise HTTPException(status_code=403, detail="Không đủ thẩm quyền đặt lại mật khẩu của Ban Giám đốc.")
        cur.execute(
            "UPDATE users SET password_hash = %s, must_change_password = TRUE WHERE id = %s",
            (pwd_hash, target_user_id),
        )
        write_audit_log(cur, user["sub"], user["role"], "RESET_USER_PASSWORD", "user", target_user_id, {"email": target["email"]})
        conn.commit()
        return {"email": target["email"], "temporary_password": raw_pwd, "message": "Đã cấp lại mật khẩu tạm thời."}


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
        cur.execute("UPDATE users SET is_active = %s WHERE id = %s", (next_state, target_user_id))
        write_audit_log(
            cur, user["sub"], user["role"], "TOGGLE_USER_ACTIVE", "user", target_user_id,
            {"email": target["email"], "note": "Mở khóa tài khoản" if next_state else "Khóa tài khoản"},
        )
        conn.commit()
        return {"user_id": target_user_id, "is_active": next_state}
