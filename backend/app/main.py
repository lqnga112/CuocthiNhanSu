from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.db import ensure_v7_schema
from app.routers import approvals, auth, contracts, copilot, legal_watchdog, movements, offboarding, onboarding


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_v7_schema()
    yield


app = FastAPI(title="TalentFlow AI — Production API (V5)", version="5.0.0", lifespan=lifespan)

origins = [o.strip() for o in settings.allowed_origins.split(",") if o.strip()]
if settings.frontend_url and settings.frontend_url not in origins:
    origins.append(settings.frontend_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=settings.allowed_origin_regex or None,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Time-Warp-Days"],
)


@app.middleware("http")
async def protect_cookie_writes(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"} and request.cookies.get(settings.auth_cookie_name):
        # Bearer clients do not use ambient cookie credentials.
        if not request.headers.get("authorization"):
            origin = request.headers.get("origin")
            if origin not in origins:
                return JSONResponse({"detail": "Origin không được phép cho phiên cookie."}, status_code=403)
    return await call_next(request)

app.include_router(auth.router)
app.include_router(onboarding.router)
app.include_router(contracts.router)
app.include_router(movements.router)
app.include_router(offboarding.router)
app.include_router(approvals.router)
app.include_router(copilot.router)
app.include_router(legal_watchdog.router)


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
