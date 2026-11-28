from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "postgresql://postgres:postgres@localhost:5432/talentflow_ai"
    jwt_secret: str = "talentflow-production-secret-change-in-cloud-env"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 10080
    demo_mode: bool = False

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
    storage_private_dir: str = "./storage_private"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


settings = Settings()
Path(settings.storage_private_dir).mkdir(parents=True, exist_ok=True)
