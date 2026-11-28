from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.routers import approvals, auth, contracts, copilot, movements, offboarding, onboarding

app = FastAPI(title="TalentFlow AI — Production API (V5)", version="5.0.0")

origins = [o.strip() for o in settings.allowed_origins.split(",") if o.strip()]
if settings.frontend_url and settings.frontend_url not in origins:
    origins.append(settings.frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(onboarding.router)
app.include_router(contracts.router)
app.include_router(movements.router)
app.include_router(offboarding.router)
app.include_router(approvals.router)
app.include_router(copilot.router)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": "5.0.0",
        "production_mode": not settings.demo_mode,
        "ai_model": settings.gemini_model,
        "ai_configured": bool(settings.gemini_api_key),
        "smtp_configured": bool(settings.smtp_user and settings.smtp_password) or bool(settings.resend_api_key),
    }
