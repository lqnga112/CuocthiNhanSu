from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


DEFAULT_JWT_SECRET = "talentflow-production-secret-change-in-cloud-env"


class Settings(BaseSettings):
    app_env: str = "local"
    database_url: str = "postgresql://postgres:postgres@localhost:5432/talentflow_ai"
    database_connect_timeout_seconds: int = 5
    jwt_secret: str = DEFAULT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60
    demo_mode: bool = False
    public_registration_enabled: bool = False
    auth_cookie_name: str = "tf_session"
    auth_cookie_secure: bool = False
    auth_cookie_samesite: str = "lax"

    # AI: Mặc định sử dụng Gemini 3.8 Flash mới nhất kèm chuỗi fallback chính thức
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.8-flash"
    gemini_fallback_model: str = "gemini-flash-latest"

    # Email thật: Ưu tiên Gmail SMTP (App Password), dự phòng Resend API
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_name: str = "GTS Việt Nam — TalentFlow AI"
    resend_api_key: str = ""

    # Cloud CORS & Storage
    frontend_url: str = "http://localhost:3000"
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    allowed_origin_regex: str = ""
    storage_private_dir: str = "./storage_private"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @model_validator(mode="after")
    def validate_production_security(self):
        if self.app_env.lower() == "production":
            if not self.jwt_secret or self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < 32:
                raise ValueError("JWT_SECRET production phải là chuỗi ngẫu nhiên có ít nhất 32 ký tự")
            if not self.auth_cookie_secure or self.auth_cookie_samesite.lower() != "none":
                raise ValueError("Production cross-site auth yêu cầu AUTH_COOKIE_SECURE=true và AUTH_COOKIE_SAMESITE=none")
        if self.auth_cookie_samesite.lower() not in {"lax", "strict", "none"}:
            raise ValueError("AUTH_COOKIE_SAMESITE phải là lax, strict hoặc none")
        return self


settings = Settings()
Path(settings.storage_private_dir).mkdir(parents=True, exist_ok=True)
