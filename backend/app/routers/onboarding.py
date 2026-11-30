import hashlib
import json
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from app.config import settings
from app.db import get_conn, write_audit_log
from app.security import generate_temporary_password, get_current_user, hash_password, require_roles
from app.services.email_service import send_magic_link_email, send_welcome_account_email
from app.services.ocr_service import extract_document_with_gemini, validate_cccd_deep

router = APIRouter(prefix="/api", tags=["onboarding"])

_RATE_LIMIT_BUCKETS: dict[str, list[datetime]] = {}

PROBATION_DAYS_BY_TIER = {
    "manager_statutory": 60,
    "college_plus": 60,
    "vocational": 30,
    "other": 6,
}


def _check_rate_limit(key: str, max_calls: int = 15, window_seconds: int = 60) -> None:
    now = datetime.now(timezone.utc)
    hits = [t for t in _RATE_LIMIT_BUCKETS.get(key, []) if (now - t).total_seconds() < window_seconds]
    if len(hits) >= max_calls:
        raise HTTPException(status_code=429, detail="Quá nhiều yêu cầu, vui lòng thử lại sau ít phút.")
    hits.append(now)
    _RATE_LIMIT_BUCKETS[key] = hits


def _next_employee_code(cur) -> str:
    cur.execute("SELECT COUNT(*) AS cnt FROM employees")
    seq = int(cur.fetchone()["cnt"]) + 1
    while True:
        cand = f"GTS-{seq:03d}"
        cur.execute("SELECT 1 FROM employees WHERE employee_code = %s", (cand,))
        if not cur.fetchone():
            return cand
        seq += 1


def _next_contract_code(cur, prefix: str) -> str:
    cur.execute("SELECT COUNT(*) AS cnt FROM contracts")
    seq = int(cur.fetchone()["cnt"]) + 1
    while True:
        cand = f"{prefix}-{seq:04d}"
        cur.execute("SELECT 1 FROM contracts WHERE contract_code = %s", (cand,))
        if not cur.fetchone():
            return cand
        seq += 1


class MagicLinkCreateRequest(BaseModel):
    email: str
    target_department_id: str
    target_position_id: str
    proposed_salary: float


class HRDocumentItem(BaseModel):
    doc_type: str
    label: str
    filename: str
    mime: str
    data_b64: str


class OnboardingSubmitRequest(BaseModel):
    full_name: str
    national_id: str
    dob: str | None = None
    gender: str | None = None
    hometown: str | None = None
    permanent_address: str | None = None
    issue_date: str | None = None
    id_expiry_date: str | None = None
    phone: str | None = None
    email: str
    bank_account: str | None = None
    education: str | None = None
    extraction_source: str = "manual"
    attachment_filename: str | None = None
    attachment_mime: str | None = None
    attachment_data_b64: str | None = None
    hr_documents: list[HRDocumentItem] = []


class RejectSubmissionRequest(BaseModel):
    reject_reason: str
    reissue_magic_link: bool = True


@router.post("/onboarding/magic-link")
def create_magic_link(body: MagicLinkCreateRequest, user: dict[str, Any] = Depends(require_roles("hr_admin", "director"))):
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=24)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT name FROM departments WHERE id = %s", (body.target_department_id,))
        dept = cur.fetchone()
        cur.execute("SELECT title FROM positions WHERE id = %s", (body.target_position_id,))
        pos = cur.fetchone()

        cur.execute(
            """
            INSERT INTO onboarding_tokens (token_hash, email, target_department_id, target_position_id, proposed_salary, expires_at, created_by)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING id
            """,
            (token_hash, body.email.strip().lower(), body.target_department_id, body.target_position_id, body.proposed_salary, expires_at, user["sub"]),
        )
        tok = cur.fetchone()
        magic_link = f"{settings.frontend_url.rstrip('/')}/onboard/{raw_token}"
        write_audit_log(cur, user["sub"], user["role"], "CREATE_MAGIC_LINK", "onboarding_token", str(tok["id"]), {"email": body.email})
        conn.commit()

    email_status = send_magic_link_email(
        body.email.strip().lower(),
        magic_link,
        department_name=dept["name"] if dept else "",
        position_title=pos["title"] if pos else "",
    )
    return {
        "token_id": str(tok["id"]),
        "magic_link": magic_link,
        "expires_at": expires_at.isoformat(),
        "email_status": email_status,
    }


@router.get("/onboarding/verify/{raw_token}")
def verify_magic_link(raw_token: str):
    _check_rate_limit(f"verify:{raw_token[:12]}", max_calls=20, window_seconds=60)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT t.id, t.email, t.expires_at, t.used_at, d.name AS department_name, p.title AS position_title
            FROM onboarding_tokens t
            LEFT JOIN departments d ON d.id = t.target_department_id
            LEFT JOIN positions p ON p.id = t.target_position_id
            WHERE t.token_hash = %s
            """,
            (token_hash,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Liên kết tiếp nhận không tồn tại.")
        if row["used_at"] is not None:
            raise HTTPException(status_code=400, detail="Liên kết tiếp nhận này đã được sử dụng.")
        if row["expires_at"] < now:
            raise HTTPException(status_code=400, detail="Liên kết tiếp nhận đã hết hạn 24 giờ.")
        return {
            "valid": True,
            "email": row["email"],
            "department_name": row["department_name"],
            "position_title": row["position_title"],
        }


@router.post("/ocr")
async def ocr_fallback_endpoint(
    file: UploadFile = File(...),
    is_demo_sample: bool = Form(default=False),
    magic_token: str = Form(...),
):
    _check_rate_limit("ocr_global", max_calls=30, window_seconds=60)
    token_hash = hashlib.sha256(magic_token.encode("utf-8")).hexdigest()
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT expires_at, used_at FROM onboarding_tokens WHERE token_hash = %s",
            (token_hash,),
        )
        token_row = cur.fetchone()
    if not token_row or token_row["used_at"] is not None or token_row["expires_at"] < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Liên kết tiếp nhận không hợp lệ hoặc đã hết hạn.")

    max_bytes = 3_500_000
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail="Tệp OCR vượt quá dung lượng cho phép (tối đa 3.5MB).")
    mime = file.content_type or "image/jpeg"
    if mime not in {"image/jpeg", "image/png", "image/webp", "application/pdf"}:
        raise HTTPException(status_code=415, detail="Định dạng OCR không được hỗ trợ.")
    signatures = {
        "image/jpeg": content.startswith(b"\xff\xd8\xff"),
        "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": content.startswith(b"RIFF") and content[8:12] == b"WEBP",
        "application/pdf": content.startswith(b"%PDF-"),
    }
    if not signatures[mime]:
        raise HTTPException(status_code=415, detail="Nội dung tệp không khớp định dạng đã khai báo.")
    result = extract_document_with_gemini(content, mime, is_demo_sample=is_demo_sample)
    data = result.get("data", {})
    cccd_check = validate_cccd_deep(data.get("national_id", ""), data.get("dob"), data.get("gender"))
    result["validation"] = cccd_check
    return result


@router.post("/validate-cccd")
def validate_cccd_endpoint(body: dict[str, Any]):
    return validate_cccd_deep(body.get("national_id", ""), body.get("dob"), body.get("gender"))


@router.post("/onboarding/submit/{raw_token}")
def submit_onboarding(raw_token: str, body: OnboardingSubmitRequest):
    _check_rate_limit(f"submit:{raw_token[:12]}", max_calls=10, window_seconds=60)
    cccd_check = validate_cccd_deep(body.national_id, body.dob, body.gender)
    if not cccd_check["is_valid"]:
        raise HTTPException(status_code=400, detail="; ".join(cccd_check["errors"]))

    if body.attachment_data_b64 and len(body.attachment_data_b64) > 5_000_000:
        raise HTTPException(status_code=400, detail="Tệp đính kèm vượt quá dung lượng cho phép (tối đa 3.5MB).")

    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM onboarding_tokens WHERE token_hash = %s FOR UPDATE", (token_hash,))
        tok = cur.fetchone()
        if not tok or tok["used_at"] is not None or tok["expires_at"] < now:
            raise HTTPException(status_code=400, detail="Liên kết tiếp nhận không hợp lệ hoặc đã hết hạn.")
        submitted_email = body.email.strip().lower()
        token_email = (tok["email"] or "").strip().lower()
        if submitted_email != token_email:
            raise HTTPException(status_code=400, detail="Email hồ sơ phải trùng với email trên liên kết tiếp nhận.")

        hr_docs_json = json.dumps([d.model_dump() for d in (body.hr_documents or [])], ensure_ascii=False)
        cur.execute(
            """
            INSERT INTO onboarding_submissions (
                token_id, full_name, national_id, dob, gender, hometown, permanent_address,
                issue_date, id_expiry_date, phone, email, bank_account, education,
                extraction_source, attachment_filename, attachment_mime, attachment_data_b64,
                hr_documents, employee_confirmed_at, status
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s::jsonb,%s,'pending')
            RETURNING id
            """,
            (
                tok["id"],
                body.full_name.strip(),
                body.national_id.strip(),
                body.dob if body.dob and body.dob != "Chưa đủ dữ liệu" else None,
                body.gender if body.gender and body.gender != "Chưa đủ dữ liệu" else None,
                body.hometown,
                body.permanent_address,
                body.issue_date if body.issue_date and body.issue_date != "Chưa đủ dữ liệu" else None,
                body.id_expiry_date if body.id_expiry_date and body.id_expiry_date != "Chưa đủ dữ liệu" else None,
                body.phone,
                token_email,
                body.bank_account,
                body.education,
                body.extraction_source,
                body.attachment_filename,
                body.attachment_mime,
                body.attachment_data_b64,
                hr_docs_json,
                now,
            ),
        )
        sub = cur.fetchone()
        cur.execute("UPDATE onboarding_tokens SET used_at = %s WHERE id = %s", (now, tok["id"]))

        # Bắn thông báo cho HR Admin biết có hồ sơ ứng viên mới nộp
        cur.execute("SELECT id FROM users WHERE role = 'hr_admin' AND COALESCE(is_active, TRUE) = TRUE")
        for hr_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (hr_u["id"], "Hồ sơ ứng viên mới nộp", f"{body.full_name.strip()} ({body.email.strip().lower()}) vừa hoàn tất xác nhận hồ sơ tiếp nhận."),
            )
        conn.commit()
        return {"submission_id": str(sub["id"]), "status": "pending", "message": "Đã gửi hồ sơ chờ Bộ phận Nhân sự phê duyệt."}


@router.get("/onboarding/submissions")
def list_submissions(user: dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT s.id, s.token_id, s.full_name, s.national_id, s.dob, s.gender, s.hometown,
                   s.permanent_address, s.issue_date, s.id_expiry_date, s.phone, s.email,
                   s.bank_account, s.education, s.extraction_source, s.attachment_filename,
                   s.attachment_mime,
                   (s.attachment_data_b64 IS NOT NULL OR jsonb_array_length(COALESCE(s.hr_documents, '[]'::jsonb)) > 0) AS has_attachment,
                   COALESCE(
                     (SELECT jsonb_agg(jsonb_build_object('doc_type', d->>'doc_type', 'label', d->>'label', 'filename', d->>'filename', 'mime', d->>'mime'))
                      FROM jsonb_array_elements(COALESCE(s.hr_documents, '[]'::jsonb)) d),
                     '[]'::jsonb
                   ) AS hr_documents_meta,
                   s.employee_confirmed_at, s.status, s.reviewed_by, s.reviewed_at,
                   s.reject_reason, s.created_at,
                   t.target_department_id, t.target_position_id, t.proposed_salary,
                   d.name AS department_name, p.title AS position_title
            FROM onboarding_submissions s
            LEFT JOIN onboarding_tokens t ON t.id = s.token_id
            LEFT JOIN departments d ON d.id = t.target_department_id
            LEFT JOIN positions p ON p.id = t.target_position_id
            ORDER BY s.created_at DESC
            """
        )
        rows = cur.fetchall()
        if user["role"] == "dept_manager":
            rows = [r for r in rows if str(r.get("target_department_id")) == user.get("department_id")]
        elif user["role"] == "employee":
            rows = [r for r in rows if (r.get("email") or "").lower() == (user.get("email") or "").lower()]
        return rows


@router.get("/onboarding/submissions/{submission_id}/attachment")
def get_submission_attachment(submission_id: str, user: dict[str, Any] = Depends(require_roles("hr_admin", "director"))):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT attachment_filename, attachment_mime, attachment_data_b64, COALESCE(hr_documents, '[]'::jsonb) AS hr_documents FROM onboarding_submissions WHERE id = %s",
            (submission_id,),
        )
        row = cur.fetchone()
        if not row or (not row["attachment_data_b64"] and not row["hr_documents"]):
            raise HTTPException(status_code=404, detail="Hồ sơ không có tệp đính kèm hoặc ảnh gốc đã được xóa sau phê duyệt.")
        write_audit_log(cur, user["sub"], user["role"], "VIEW_ONBOARDING_ATTACHMENT", "onboarding_token", submission_id, {})
        conn.commit()
        return row


@router.post("/onboarding/submissions/{submission_id}/reject")
def reject_submission(
    submission_id: str,
    body: RejectSubmissionRequest,
    user: dict[str, Any] = Depends(require_roles("hr_admin", "director")),
):
    if not body.reject_reason.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập lý do từ chối hồ sơ.")

    new_magic_link = None
    email_status = None
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT s.*, t.target_department_id, t.target_position_id, t.proposed_salary,
                   d.name AS department_name, p.title AS position_title
            FROM onboarding_submissions s
            LEFT JOIN onboarding_tokens t ON t.id = s.token_id
            LEFT JOIN departments d ON d.id = t.target_department_id
            LEFT JOIN positions p ON p.id = t.target_position_id
            WHERE s.id = %s FOR UPDATE OF s
            """,
            (submission_id,),
        )
        sub = cur.fetchone()
        if not sub:
            raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ ứng viên.")
        if sub["status"] != "pending":
            raise HTTPException(status_code=400, detail="Hồ sơ này đã được xử lý trước đó.")

        cur.execute(
            """
            UPDATE onboarding_submissions
            SET status = 'rejected', reject_reason = %s, reviewed_by = %s, reviewed_at = NOW(),
                attachment_data_b64 = NULL
            WHERE id = %s
            """,
            (body.reject_reason.strip(), user["sub"], submission_id),
        )

        if body.reissue_magic_link and sub["target_department_id"] and sub["target_position_id"]:
            raw_token = secrets.token_urlsafe(32)
            token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
            expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
            cur.execute(
                """
                INSERT INTO onboarding_tokens (token_hash, email, target_department_id, target_position_id, proposed_salary, expires_at, created_by)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (token_hash, sub["email"], sub["target_department_id"], sub["target_position_id"], sub["proposed_salary"] or 12000000, expires_at, user["sub"]),
            )
            new_magic_link = f"{settings.frontend_url.rstrip('/')}/onboard/{raw_token}"

        write_audit_log(
            cur, user["sub"], user["role"], "REJECT_ONBOARDING", "onboarding_token", submission_id,
            {"email": sub["email"], "reason": body.reject_reason.strip()},
        )
        conn.commit()

    if new_magic_link:
        email_status = send_magic_link_email(
            sub["email"],
            new_magic_link,
            department_name=sub.get("department_name") or "",
            position_title=sub.get("position_title") or "",
        )
    return {
        "status": "rejected",
        "reissued_magic_link": new_magic_link,
        "email_status": email_status,
        "message": "Đã từ chối hồ sơ và xóa ảnh gốc tạm thời.",
    }


@router.post("/onboarding/submissions/{submission_id}/approve")
def approve_submission(submission_id: str, user: dict[str, Any] = Depends(require_roles("hr_admin", "director"))):
    """
    Khép kín tiếp nhận nhân sự thật:
    1. Tạo mã nhân sự GTS-xxx + Đợt làm việc 1 + Quá trình công tác ban đầu.
    2. Tự động phát hành Hợp đồng Thử việc đầu tiên (HD-TV-xxxx) tuân thủ số ngày tối đa Điều 25 BLLĐ 2019.
    3. Tự động cấp Tài khoản đăng nhập nội bộ (role='employee') kèm gửi Email thông tin đăng nhập.
    4. Xóa trắng hoàn toàn dữ liệu ảnh CCCD gốc theo Luật BVDLCN 91/2025/QH15 & Nghị định 13.
    """
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT s.*, t.target_department_id, t.target_position_id, t.proposed_salary
            FROM onboarding_submissions s
            LEFT JOIN onboarding_tokens t ON t.id = s.token_id
            WHERE s.id = %s FOR UPDATE OF s
            """,
            (submission_id,),
        )
        sub = cur.fetchone()
        if not sub:
            raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ chờ duyệt.")
        if sub["status"] != "pending":
            raise HTTPException(status_code=400, detail="Hồ sơ này đã được xử lý trước đó.")

        cur.execute("SELECT id FROM employees WHERE national_id = %s", (sub["national_id"],))
        if cur.fetchone():
            raise HTTPException(status_code=400, detail=f"Số CCCD {sub['national_id']} đã tồn tại trong danh bạ nhân sự!")

        emp_code = _next_employee_code(cur)
        dept_id = sub["target_department_id"]
        pos_id = sub["target_position_id"]
        if not dept_id:
            cur.execute("SELECT id FROM departments LIMIT 1")
            dept_id = cur.fetchone()["id"]
        if not pos_id:
            cur.execute("SELECT id FROM positions WHERE code = 'DEV_FE' LIMIT 1")
            pos_id = cur.fetchone()["id"]

        cur.execute("SELECT required_education_level FROM positions WHERE id = %s", (pos_id,))
        pos_row = cur.fetchone()
        edu_tier = pos_row["required_education_level"] if pos_row else "college_plus"
        prob_days = PROBATION_DAYS_BY_TIER.get(edu_tier, 60)

        email_clean = (sub["email"] or "").strip().lower()
        cur.execute("SELECT 1 FROM employees WHERE email = %s", (email_clean,))
        emp_email = email_clean if not cur.fetchone() else f"{emp_code.lower()}@gts.vn"

        cur.execute(
            """
            INSERT INTO employees (
                employee_code, full_name, national_id, dob, gender, hometown, permanent_address,
                phone, email, bank_account, department_id, position_id, level_name, current_status
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'Junior','probation')
            RETURNING id
            """,
            (
                emp_code, sub["full_name"], sub["national_id"], sub["dob"], sub["gender"],
                sub["hometown"], sub["permanent_address"], sub["phone"], emp_email,
                sub["bank_account"], dept_id, pos_id,
            ),
        )
        emp = cur.fetchone()

        hire_d = date.today()
        cur.execute(
            """
            INSERT INTO employment_periods (employee_id, period_number, hire_date, status)
            VALUES (%s, 1, %s, 'active') RETURNING id
            """,
            (emp["id"], hire_d),
        )
        period = cur.fetchone()

        salary = float(sub["proposed_salary"] or 12000000)
        cur.execute(
            """
            INSERT INTO career_movements (
                employee_id, period_id, movement_type, department_id, position_id,
                level_name, salary, valid_from, reason, created_by
            )
            VALUES (%s,%s,'onboard',%s,%s,'Junior',%s,%s,'Tiếp nhận nhân sự mới qua Cổng Onboarding',%s)
            """,
            (emp["id"], period["id"], dept_id, pos_id, salary, hire_d, user["sub"]),
        )

        # Tự động phát hành Hợp đồng Thử việc đầu tiên (đúng chuẩn Điều 25 BLLĐ 2019)
        prob_valid_to = hire_d + timedelta(days=prob_days - 1)
        contract_code = _next_contract_code(cur, "HD-TV")
        cur.execute(
            """
            INSERT INTO contracts (
                employee_id, period_id, contract_code, contract_type, position_id,
                salary, base_salary_reference, valid_from, valid_to, status, reason, created_by
            )
            VALUES (%s, %s, %s, 'probation', %s, %s, %s, %s, %s, 'active', %s, %s)
            """,
            (
                emp["id"], period["id"], contract_code, pos_id, salary, salary,
                hire_d, prob_valid_to,
                f"Hợp đồng thử việc {prob_days} ngày khi tiếp nhận mới (Điều 25 BLLĐ 2019)",
                user["sub"],
            ),
        )

        # Tự động cấp Tài khoản đăng nhập nội bộ cho nhân sự mới (mật khẩu tạm ngẫu nhiên)
        temp_password = None
        cur.execute("SELECT id FROM users WHERE email = %s", (emp_email,))
        existing_u = cur.fetchone()
        if not existing_u:
            temp_password = generate_temporary_password()
            cur.execute(
                """
                INSERT INTO users (email, password_hash, full_name, role, department_id, employee_id, is_active, must_change_password, token_version)
                VALUES (%s, %s, %s, 'employee', %s, %s, TRUE, TRUE, 1)
                RETURNING id
                """,
                (emp_email, hash_password(temp_password), sub["full_name"], dept_id, emp["id"]),
            )
            new_u = cur.fetchone()
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (
                    new_u["id"],
                    f"Chào mừng gia nhập GTS Việt Nam ({emp_code})",
                    f"Hợp đồng thử việc {contract_code} đã được phát hành. Vui lòng mở Hồ sơ 360° để kiểm tra và ký xác nhận điện tử.",
                ),
            )

        # Xóa trắng dữ liệu ảnh CCCD gốc ngay sau khi duyệt (Nghị định 13 & Luật 91/2025/QH15)
        cur.execute(
            """
            UPDATE onboarding_submissions
            SET status = 'approved', reviewed_by = %s, reviewed_at = NOW(),
                attachment_data_b64 = NULL
            WHERE id = %s
            """,
            (user["sub"], submission_id),
        )
        for path_col in ("id_card_front_path", "id_card_back_path"):
            p = sub.get(path_col)
            if p and Path(p).exists():
                Path(p).unlink(missing_ok=True)

        write_audit_log(
            cur, user["sub"], user["role"], "APPROVE_ONBOARDING", "employee", str(emp["id"]),
            {"employee_code": emp_code, "contract_code": contract_code, "email": emp_email},
        )
        conn.commit()

    email_status = None
    if temp_password:
        email_status = send_welcome_account_email(emp_email, sub["full_name"], emp_code, temp_password, contract_code)

    return {
        "employee_id": str(emp["id"]),
        "employee_code": emp_code,
        "contract_code": contract_code,
        "account_email": emp_email,
        "temporary_password": temp_password if settings.demo_mode else None,
        "email_status": email_status,
        "status": "approved",
    }
