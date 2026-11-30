from datetime import date, datetime, timedelta, timezone
import secrets
import string
from typing import Any
import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.config import settings
from app.db import get_conn

bearer_scheme = HTTPBearer(auto_error=False)

PASSWORD_CHANGE_ALLOWLIST = {"/api/auth/change-password", "/api/auth/me"}


def generate_temporary_password(length: int = 12) -> str:
    """Sinh mật khẩu tạm thời ngẫu nhiên an toàn (độ dài tối thiểu 12 ký tự)."""
    length = max(length, 12)
    upper = string.ascii_uppercase
    lower = string.ascii_lowercase
    digits = string.digits
    symbols = "!@#$%^&*"
    all_chars = upper + lower + digits + symbols
    chars = [
        secrets.choice(upper),
        secrets.choice(lower),
        secrets.choice(digits),
        secrets.choice(symbols),
    ] + [secrets.choice(all_chars) for _ in range(length - 4)]
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def create_access_token(user: dict[str, Any]) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["id"]),
        "email": user["email"],
        "role": user["role"],
        "department_id": str(user["department_id"]) if user.get("department_id") else None,
        "employee_id": str(user["employee_id"]) if user.get("employee_id") else None,
        "full_name": user["full_name"],
        "tv": int(user.get("token_version", 1)),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def set_auth_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=token,
        max_age=settings.jwt_expire_minutes * 60,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite.lower(),
        path="/",
    )


def clear_auth_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.auth_cookie_name,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite=settings.auth_cookie_samesite.lower(),
        path="/",
    )


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    token = credentials.credentials if credentials else request.cookies.get(settings.auth_cookie_name)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Thiếu JWT token xác thực")
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token không hợp lệ hoặc đã hết hạn")

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token không chứa định danh người dùng")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT id, email, full_name, role, department_id, employee_id,
                   COALESCE(is_active, TRUE) AS is_active,
                   COALESCE(must_change_password, FALSE) AS must_change_password,
                   COALESCE(token_version, 1) AS token_version
            FROM users
            WHERE id = %s
            """,
            (user_id,),
        )
        db_user = cur.fetchone()

    if not db_user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Tài khoản không tồn tại hoặc đã bị xóa")
    if not db_user["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Tài khoản đã bị khóa hoặc ngừng hoạt động. Phiên đăng nhập không còn hiệu lực.",
        )
    if int(payload.get("tv", 0)) != int(db_user["token_version"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập đã bị vô hiệu hóa do thay đổi bảo mật. Vui lòng đăng nhập lại.",
        )
    if payload.get("role") != db_user["role"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Quyền hạn tài khoản đã thay đổi. Vui lòng đăng nhập lại.",
        )

    if db_user["must_change_password"] and request.url.path not in PASSWORD_CHANGE_ALLOWLIST:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tài khoản đang sử dụng mật khẩu tạm thời. Vui lòng đổi mật khẩu trước khi sử dụng các chức năng khác.",
        )

    return {
        "sub": str(db_user["id"]),
        "id": str(db_user["id"]),
        "email": db_user["email"],
        "full_name": db_user["full_name"],
        "role": db_user["role"],
        "department_id": str(db_user["department_id"]) if db_user.get("department_id") else None,
        "employee_id": str(db_user["employee_id"]) if db_user.get("employee_id") else None,
        "must_change_password": bool(db_user["must_change_password"]),
        "token_version": int(db_user["token_version"]),
    }


def require_roles(*allowed_roles: str):
    def _checker(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user.get("role") not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Không đủ quyền. Yêu cầu một trong các vai trò: {', '.join(allowed_roles)}",
            )
        return user

    return _checker


def get_system_date(request: Request, x_time_warp_days: int | None = Header(default=0)) -> date:
    """
    Chỉ dùng cho logic nghiệp vụ hợp đồng (cảnh báo hết hạn, Điều 20).
    Hạn Magic Link, rate limit và JWT session luôn dùng đồng hồ thật datetime.now(timezone.utc).
    """
    offset = 0
    if settings.demo_mode:
        cookie_val = request.cookies.get("tf_time_warp_days")
        if cookie_val is not None:
            try:
                offset = int(cookie_val)
            except ValueError:
                offset = 0
        elif x_time_warp_days:
            offset = int(x_time_warp_days)
    offset = max(0, min(offset, 365))
    return date.today() + timedelta(days=offset)
