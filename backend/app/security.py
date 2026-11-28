from datetime import date, datetime, timedelta, timezone
from typing import Any
import bcrypt
import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from app.config import settings

bearer_scheme = HTTPBearer(auto_error=False)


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
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Thiếu JWT token xác thực")
    try:
        payload = jwt.decode(credentials.credentials, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        return payload
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token không hợp lệ hoặc đã hết hạn")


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
