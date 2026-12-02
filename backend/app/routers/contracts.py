from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import hashlib
import json
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from app.db import get_conn, write_audit_log
from app.legal.engine import audit_contract_rules, compute_contract_diff, get_citation_by_id
from app.security import get_current_user, get_system_date, require_roles, verify_password
from app.salary_policy import current_salary, require_recorded_salary
from app.services.ocr_service import explain_legal_and_diff

router = APIRouter(prefix="/api", tags=["contracts-employees"])


def _clean_row(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if row is None:
        return None
    row.pop("valid_range", None)
    return row


def _clean_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    for r in rows:
        r.pop("valid_range", None)
    return rows


class ContractCreateRequest(BaseModel):
    employee_id: str
    contract_type: str  # probation | fixed_term | indefinite
    position_id: str
    salary: float
    base_salary_reference: float | None = None
    valid_from: date
    valid_to: date | None = None
    is_foreign_or_elderly_exception: bool = False
    reason: str
    confirmation_hours: int | None = None


class ContractReviewRequest(BaseModel):
    action: str  # confirm | feedback
    confirm_salary: bool = False
    feedback_note: str | None = None


class ContractReviseRequest(BaseModel):
    contract_type: str
    position_id: str
    salary: float
    base_salary_reference: float | None = None
    valid_from: date
    valid_to: date | None = None
    is_foreign_or_elderly_exception: bool = False
    reason: str
    confirmation_hours: int | None = None


class DeclineSignRequest(BaseModel):
    reason: str


@router.get("/employees")
def list_employees(user: dict[str, Any] = Depends(get_current_user)):
    """
    PII Masking thực hiện ở tầng Postgres (`fn_get_employees_by_role`).
    """
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT * FROM fn_get_employees_by_role(%s, %s, %s)",
            (user["role"], user.get("department_id"), user.get("employee_id")),
        )
        return cur.fetchall()


@router.get("/employees/{employee_id}/detail")
def get_employee_detail(employee_id: str, user: dict[str, Any] = Depends(get_current_user)):
    if user["role"] == "employee" and user.get("employee_id") != employee_id:
        raise HTTPException(status_code=403, detail="Chỉ được xem hồ sơ của chính mình")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT * FROM fn_get_employees_by_role(%s, %s, %s) WHERE id = %s",
            (user["role"], user.get("department_id"), user.get("employee_id"), employee_id),
        )
        emp = cur.fetchone()
        if not emp:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự")

        cur.execute(
            "SELECT dob, gender, permanent_address, bank_account, phone, national_id FROM employees WHERE id = %s",
            (employee_id,),
        )
        extra_emp = cur.fetchone() or {}
        emp["dob"] = extra_emp.get("dob")
        emp["gender"] = extra_emp.get("gender")
        emp["permanent_address"] = extra_emp.get("permanent_address")
        emp["bank_account"] = extra_emp.get("bank_account") if user["role"] in ("hr_admin", "director") or user.get("employee_id") == employee_id else None
        if user["role"] in ("hr_admin", "director") or user.get("employee_id") == employee_id:
            emp["raw_phone"] = extra_emp.get("phone")
            emp["unmasked_national_id"] = extra_emp.get("national_id")

        cur.execute(
            """
            SELECT c.*, p.title AS position_title, p.required_education_level, e.national_id AS unmasked_national_id,
                   u_mgr.full_name AS manager_confirmed_by_name,
                   u_fb.full_name AS feedback_by_name,
                   u_fb.role AS feedback_by_role,
                   u_dec.full_name AS sign_declined_by_name,
                   u_dec.role AS sign_declined_by_role
            FROM contracts c
            JOIN positions p ON p.id = c.position_id
            JOIN employees e ON e.id = c.employee_id
            LEFT JOIN users u_mgr ON u_mgr.id = c.manager_confirmed_by
            LEFT JOIN users u_fb ON u_fb.id = c.feedback_by
            LEFT JOIN users u_dec ON u_dec.id = c.sign_declined_by
            WHERE c.employee_id = %s AND c.superseded_at IS NULL
            ORDER BY c.valid_from DESC, c.recorded_at DESC
            """,
            (employee_id,),
        )
        contracts = cur.fetchall()
        try:
            approved_salary = current_salary(cur, employee_id)
        except HTTPException as exc:
            if exc.status_code != 409:
                raise
            approved_salary = None
        active_contract = next((c for c in contracts if c["status"] == "active"), None)
        approved_base_salary_reference = active_contract["base_salary_reference"] or active_contract["salary"] if active_contract else approved_salary

        cur.execute(
            "SELECT * FROM employment_periods WHERE employee_id = %s ORDER BY period_number DESC",
            (employee_id,),
        )
        periods = cur.fetchall()

        cur.execute(
            "SELECT * FROM checklist_items WHERE employee_id = %s ORDER BY category, item_name",
            (employee_id,),
        )
        checklist = cur.fetchall()

        cur.execute("SELECT * FROM nda_tracking WHERE employee_id = %s ORDER BY created_at DESC", (employee_id,))
        ndas = cur.fetchall()

        resignation_request = None
        active_period = next((p for p in periods if p["status"] == "active"), None)
        if active_period:
            cur.execute(
                """
                SELECT details_json, created_at
                FROM audit_logs
                WHERE action = 'EMPLOYEE_RESIGNATION_REQUEST'
                  AND entity_id = %s
                  AND created_at >= %s
                ORDER BY created_at DESC
                LIMIT 1
                """,
                (employee_id, active_period["created_at"]),
            )
            rr = cur.fetchone()
            if rr:
                details = rr["details_json"] or {}
                resignation_request = {
                    "proposed_leave_date": details.get("proposed_leave_date"),
                    "leave_reason": details.get("leave_reason"),
                    "notice_check": details.get("notice_check"),
                    "is_compliant": details.get("is_compliant"),
                    "submitted_at": rr["created_at"],
                }

        write_audit_log(cur, user["sub"], user["role"], "VIEW_EMPLOYEE_DETAIL", "employee", employee_id, {})
        conn.commit()
        return {
            "employee": emp,
            "approved_salary": approved_salary if user["role"] in ("hr_admin", "director") or user.get("employee_id") == employee_id else None,
            "approved_base_salary_reference": approved_base_salary_reference if user["role"] in ("hr_admin", "director") or user.get("employee_id") == employee_id else None,
            "contracts": _clean_rows(contracts),
            "periods": periods,
            "checklist": checklist,
            "ndas": ndas,
            "resignation_request": resignation_request,
        }


@router.get("/employees/{employee_id}/timeline")
def get_employee_timeline(
    employee_id: str,
    as_of: date | None = None,
    user: dict[str, Any] = Depends(get_current_user),
):
    if user["role"] == "employee" and user.get("employee_id") != employee_id:
        raise HTTPException(status_code=403, detail="Không có quyền xem timeline nhân sự khác")

    with get_conn() as conn, conn.cursor() as cur:
        if user["role"] == "dept_manager":
            cur.execute("SELECT department_id FROM employees WHERE id = %s", (employee_id,))
            emp_row = cur.fetchone()
            if not emp_row or str(emp_row["department_id"]) != user.get("department_id"):
                raise HTTPException(status_code=403, detail="Dept Manager chỉ được xem timeline nhân sự thuộc phòng ban mình")
        cur.execute(
            """
            SELECT * FROM (
                SELECT
                    m.*,
                    d.name AS department_name,
                    p.title AS position_title,
                    ep.period_number,
                    LAG(d.name) OVER (PARTITION BY m.period_id ORDER BY m.valid_from, m.recorded_at) AS prev_department_name,
                    LAG(p.title) OVER (PARTITION BY m.period_id ORDER BY m.valid_from, m.recorded_at) AS prev_position_title,
                    LAG(m.level_name) OVER (PARTITION BY m.period_id ORDER BY m.valid_from, m.recorded_at) AS prev_level_name,
                    LAG(m.salary) OVER (PARTITION BY m.period_id ORDER BY m.valid_from, m.recorded_at) AS prev_salary
                FROM career_movements m
                JOIN departments d ON d.id = m.department_id
                JOIN positions p ON p.id = m.position_id
                JOIN employment_periods ep ON ep.id = m.period_id
                WHERE m.employee_id = %s AND m.superseded_at IS NULL
            ) sub
            ORDER BY sub.period_number DESC, sub.valid_from DESC, sub.recorded_at DESC
            """,
            (employee_id,),
        )
        timeline = cur.fetchall()

        snapshot = None
        if as_of is not None:
            cur.execute(
                """
                SELECT m.*, d.name AS department_name, p.title AS position_title, ep.period_number
                FROM career_movements m
                JOIN departments d ON d.id = m.department_id
                JOIN positions p ON p.id = m.position_id
                JOIN employment_periods ep ON ep.id = m.period_id
                WHERE m.employee_id = %s
                  AND m.superseded_at IS NULL
                  AND m.valid_from <= %s
                  AND (m.valid_to IS NULL OR m.valid_to >= %s)
                ORDER BY m.valid_from DESC LIMIT 1
                """,
                (employee_id, as_of, as_of),
            )
            mov_snap = cur.fetchone()
            cur.execute(
                """
                SELECT c.*, p.title AS position_title
                FROM contracts c
                JOIN positions p ON p.id = c.position_id
                WHERE c.employee_id = %s
                  AND c.superseded_at IS NULL
                  AND c.status IN ('active','expired')
                  AND c.valid_from <= %s
                  AND (c.valid_to IS NULL OR c.valid_to >= %s)
                ORDER BY c.valid_from DESC LIMIT 1
                """,
                (employee_id, as_of, as_of),
            )
            con_snap = cur.fetchone()
            snapshot = {
                "as_of": as_of.isoformat(),
                "movement": _clean_row(mov_snap),
                "contract": _clean_row(con_snap),
                "status_message": "Có dữ liệu tại thời điểm tra cứu" if (mov_snap or con_snap) else "Chưa đủ dữ liệu tại ngày đã chọn",
            }
        return {"timeline": _clean_rows(timeline), "snapshot": snapshot}


@router.post("/contract-audit")
def run_contract_audit(body: ContractCreateRequest, user: dict[str, Any] = Depends(get_current_user)):
    if user["role"] == "employee" and user.get("employee_id") != body.employee_id:
        raise HTTPException(status_code=403, detail="Chỉ được kiểm tra hợp đồng của chính mình")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT title, required_education_level FROM positions WHERE id = %s", (body.position_id,))
        pos = cur.fetchone()
        if not pos:
            raise HTTPException(status_code=404, detail="Không tìm thấy vị trí công tác")

        cur.execute(
            """
            SELECT c.*, p.title AS position_title
            FROM contracts c
            JOIN positions p ON p.id = c.position_id
            WHERE c.employee_id = %s AND c.superseded_at IS NULL
            ORDER BY c.valid_from DESC
            """,
            (body.employee_id,),
        )
        history = cur.fetchall()
        prior_probation = sum(
            1
            for h in history
            if h["contract_type"] == "probation"
            and str(h["position_id"]) == body.position_id
            and h.get("status") in ("active", "expired")
        )
        prior_fixed = sum(
            1
            for h in history
            if h["contract_type"] == "fixed_term"
            and not str(h.get("contract_code") or "").startswith("PL-")
            and h.get("status") in ("active", "expired")
        )
        prev_contract = next((h for h in history if h.get("status") in ("active", "expired")), history[0] if history else None)

        audit = audit_contract_rules(
            contract_type=body.contract_type,
            required_education_level=pos["required_education_level"],
            valid_from=body.valid_from,
            valid_to=body.valid_to,
            salary=body.salary,
            base_salary_reference=body.base_salary_reference,
            prior_probation_same_job=prior_probation,
            prior_fixed_term_count=prior_fixed,
            is_foreign_or_elderly_exception=body.is_foreign_or_elderly_exception,
        )
        new_c = {
            "contract_type": body.contract_type,
            "position_title": pos["title"],
            "salary": body.salary,
            "valid_from": body.valid_from.isoformat(),
            "valid_to": body.valid_to.isoformat() if body.valid_to else None,
        }
        diff = compute_contract_diff(prev_contract, new_c)
        explanation = explain_legal_and_diff(audit, diff)
        return {"audit": audit, "diff": diff, "ai_explanation": explanation}


@router.post("/contracts")
def create_contract_request(body: ContractCreateRequest, user: dict[str, Any] = Depends(require_roles("hr_admin"))):
    if not body.reason.strip():
        raise HTTPException(status_code=400, detail="Bắt buộc nhập lý do tạo/gia hạn hợp đồng")

    audit_bundle = run_contract_audit(body, user)
    if not audit_bundle["audit"]["is_compliant"]:
        raise HTTPException(status_code=400, detail={"message": "Hợp đồng vi phạm quy tắc BLLĐ 2019", "violations": audit_bundle["audit"]["violations"]})

    with get_conn() as conn, conn.cursor() as cur:
        require_recorded_salary(cur, body.employee_id, body.salary)
        cur.execute(
            "SELECT base_salary_reference FROM contracts WHERE employee_id = %s AND superseded_at IS NULL AND status = 'active' ORDER BY valid_from DESC LIMIT 1",
            (body.employee_id,),
        )
        prior_contract = cur.fetchone()
        approved_reference = Decimal(str((prior_contract or {}).get("base_salary_reference") or body.salary))
        if body.base_salary_reference is not None and Decimal(str(body.base_salary_reference)) != approved_reference:
            raise HTTPException(status_code=403, detail="HR không được thay đổi mức lương tham chiếu đã ghi nhận.")
        cur.execute("SELECT id FROM employment_periods WHERE employee_id = %s AND status = 'active' ORDER BY period_number DESC LIMIT 1", (body.employee_id,))
        period = cur.fetchone()
        if not period:
            raise HTTPException(status_code=400, detail="Nhân sự không có đợt làm việc đang hoạt động")

        cur.execute("SELECT id, employee_code, full_name, department_id FROM employees WHERE id = %s", (body.employee_id,))
        emp_info = cur.fetchone()
        if not emp_info:
            raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ nhân sự")

        cur.execute("SELECT value FROM system_configs WHERE key = 'contract_confirmation_hours'")
        cfg_hrs = cur.fetchone()
        default_hrs = int(float(cfg_hrs["value"])) if cfg_hrs else 48
        conf_hours = max(4, min(int(body.confirmation_hours or default_hrs), 168))
        deadline = datetime.now(timezone.utc) + timedelta(hours=conf_hours)

        cur.execute("SELECT COUNT(*) AS cnt FROM contracts")
        seq = int(cur.fetchone()["cnt"]) + 1
        while True:
            contract_code = f"HD-{seq:04d}"
            cur.execute("SELECT 1 FROM contracts WHERE contract_code = %s", (contract_code,))
            if not cur.fetchone():
                break
            seq += 1

        # Luồng mới: Bắn về cho Nhân sự và Trưởng phòng xác nhận thông tin & mức lương trước, sau đó tự động trình Giám đốc
        cur.execute(
            """
            INSERT INTO contracts (
                employee_id, period_id, contract_code, contract_type, position_id,
                salary, base_salary_reference, valid_from, valid_to,
                is_foreign_or_elderly_exception, status, reason, created_by, confirmation_deadline
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'pending_review',%s,%s,%s)
            RETURNING id
            """,
            (
                body.employee_id, period["id"], contract_code, body.contract_type, body.position_id,
                body.salary, body.base_salary_reference, body.valid_from, body.valid_to,
                body.is_foreign_or_elderly_exception, body.reason, user["sub"], deadline,
            ),
        )
        contract = cur.fetchone()

        payload_data = {
            "contract_code": contract_code,
            "contract_type": body.contract_type,
            "position_id": body.position_id,
            "salary": body.salary,
            "base_salary_reference": body.base_salary_reference,
            "valid_from": body.valid_from.isoformat(),
            "valid_to": body.valid_to.isoformat() if body.valid_to else None,
            "reason": body.reason,
            "confirmation_hours": conf_hours,
            "confirmation_deadline": deadline.isoformat(),
        }
        cur.execute(
            """
            INSERT INTO approval_requests (
                request_type, target_employee_id, target_entity_id,
                payload_json, diff_summary_json, legal_warnings_json,
                required_approver_role, workflow_stage, confirmation_deadline, created_by
            )
            VALUES ('contract_new', %s, %s, %s::jsonb, %s::jsonb, %s::jsonb, 'emp_and_manager', 'emp_mgr_confirm', %s, %s)
            RETURNING id
            """,
            (
                body.employee_id, contract["id"],
                json.dumps(payload_data, ensure_ascii=False, default=str),
                json.dumps(audit_bundle["diff"], ensure_ascii=False, default=str),
                json.dumps(audit_bundle["audit"], ensure_ascii=False, default=str),
                deadline, user["sub"],
            ),
        )
        req = cur.fetchone()

        deadline_str = deadline.astimezone(timezone(timedelta(hours=7))).strftime("%H:%M %d/%m/%Y")
        salary_str = f"{int(body.salary):,} VNĐ".replace(",", ".")

        # 1. Bắn thông báo cho Nhân sự xác nhận thông tin & mức lương
        cur.execute("SELECT id FROM users WHERE employee_id = %s AND COALESCE(is_active, TRUE) = TRUE", (body.employee_id,))
        for emp_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (
                    emp_u["id"],
                    f"Cần xác nhận hợp đồng {contract_code} (Hạn: {deadline_str})",
                    f"Phòng Nhân sự vừa soạn hợp đồng {contract_code} với mức lương {salary_str}. Vui lòng kiểm tra thông tin, xác nhận mức lương hoặc gửi phản hồi ngược nếu có sai sót trước {deadline_str}.",
                ),
            )

        # 2. Bắn thông báo cho Trưởng phòng xác nhận trước khi gửi Giám đốc
        cur.execute(
            "SELECT id FROM users WHERE role = 'dept_manager' AND department_id = %s AND COALESCE(is_active, TRUE) = TRUE",
            (emp_info["department_id"],),
        )
        for mgr_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (
                    mgr_u["id"],
                    f"Trưởng phòng xác nhận HĐ {contract_code} — {emp_info['employee_code']}",
                    f"Hợp đồng {contract_code} của {emp_info['full_name']} (Lương: {salary_str}) cần Trưởng phòng xác nhận cùng nhân sự trước {deadline_str} để trình Ban Giám đốc phê duyệt.",
                ),
            )

        write_audit_log(
            cur, user["sub"], user["role"], "CREATE_CONTRACT_REQUEST", "contract", str(contract["id"]),
            {"contract_code": contract_code, "required_role": "emp_and_manager", "confirmation_hours": conf_hours, "salary": body.salary},
        )
        conn.commit()
        return {
            "contract_id": str(contract["id"]),
            "approval_request_id": str(req["id"]),
            "required_approver_role": "emp_and_manager",
            "workflow_stage": "emp_mgr_confirm",
            "confirmation_deadline": deadline.isoformat(),
        }


@router.post("/contracts/{contract_id}/confirm-review")
def confirm_or_feedback_contract(
    contract_id: str,
    body: ContractReviewRequest,
    user: dict[str, Any] = Depends(get_current_user),
):
    """
    Bước 1 quy trình Hợp đồng:
    - Nhân sự (employee) và Trưởng phòng (dept_manager) kiểm tra thông tin & xác nhận mức lương trước thời hạn.
    - Nếu sai thông tin: gửi feedback ngược về HR (status = 'feedback_requested').
    - Khi CẢ Nhân sự và Trưởng phòng đã xác nhận: tự động chuyển lên Ban Giám đốc phê duyệt cuối.
    """
    if body.action not in ("confirm", "feedback"):
        raise HTTPException(status_code=400, detail="action phải là 'confirm' hoặc 'feedback'.")
    if body.action == "feedback" and not (body.feedback_note or "").strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập nội dung phản hồi / thông tin bị sai để gửi ngược về HR.")
    if body.action == "confirm" and not body.confirm_salary:
        raise HTTPException(status_code=400, detail="Bắt buộc tích chọn Xác nhận mức lương trước khi đồng ý thông tin hợp đồng.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT c.*, e.employee_code, e.full_name, e.department_id
            FROM contracts c
            JOIN employees e ON e.id = c.employee_id
            WHERE c.id = %s FOR UPDATE OF c
            """,
            (contract_id,),
        )
        c = cur.fetchone()
        if not c:
            raise HTTPException(status_code=404, detail="Không tìm thấy hợp đồng.")
        if c["status"] not in ("pending_review", "feedback_requested"):
            raise HTTPException(status_code=400, detail="Hợp đồng không còn ở giai đoạn chờ Nhân sự & Trưởng phòng xác nhận.")

        is_target_emp = bool(user.get("employee_id") and str(c["employee_id"]) == str(user.get("employee_id")))
        is_dept_mgr = user["role"] == "dept_manager" and str(c["department_id"]) == str(user.get("department_id")) and not is_target_emp

        if not is_target_emp and not is_dept_mgr:
            raise HTTPException(status_code=403, detail="Chỉ chính Nhân sự đứng tên hợp đồng hoặc Trưởng phòng trực tiếp mới được xác nhận/phản hồi bước này.")

        cur.execute(
            """
            SELECT id, created_by FROM approval_requests
            WHERE target_entity_id = %s AND request_type IN ('contract_new', 'contract_renew')
            ORDER BY created_at DESC LIMIT 1
            """,
            (contract_id,),
        )
        ar = cur.fetchone()

        # Trường hợp 1: Gửi feedback ngược khi sai thông tin
        if body.action == "feedback":
            note = (body.feedback_note or "").strip()
            cur.execute(
                """
                UPDATE contracts
                SET status = 'feedback_requested',
                    feedback_note = %s,
                    feedback_by = %s,
                    feedback_at = NOW()
                WHERE id = %s
                """,
                (note, user["sub"], contract_id),
            )
            if ar:
                cur.execute(
                    """
                    UPDATE approval_requests
                    SET status = 'feedback_requested',
                        workflow_stage = 'feedback_requested',
                        feedback_note = %s,
                        feedback_by = %s,
                        feedback_at = NOW()
                    WHERE id = %s
                    """,
                    (note, user["sub"], ar["id"]),
                )

            sender_label = "Nhân sự" if is_target_emp else "Trưởng phòng"
            cur.execute("SELECT id FROM users WHERE role = 'hr_admin' AND COALESCE(is_active, TRUE) = TRUE")
            for hr_u in cur.fetchall():
                cur.execute(
                    "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                    (
                        hr_u["id"],
                        f"Phản hồi sai thông tin HĐ {c['contract_code']} ({sender_label})",
                        f"{user['full_name']} ({sender_label}) báo sai thông tin hợp đồng {c['contract_code']} của {c['full_name']}: \"{note}\". Vui lòng chỉnh sửa và gửi lại.",
                    ),
                )

            write_audit_log(
                cur, user["sub"], user["role"], "CONTRACT_FEEDBACK_REQUESTED", "contract", contract_id,
                {"contract_code": c["contract_code"], "employee_code": c["employee_code"], "reason": note},
            )
            conn.commit()
            return {
                "status": "feedback_requested",
                "message": "Đã gửi phản hồi sai thông tin ngược về Phòng Nhân sự (HR) để điều chỉnh.",
            }

        # Trường hợp 2: Xác nhận thông tin & mức lương
        if c.get("confirmation_deadline") and datetime.now(timezone.utc) > c["confirmation_deadline"]:
            raise HTTPException(
                status_code=400,
                detail="Đã quá thời hạn xác nhận hợp đồng. Vui lòng gửi phản hồi ngược hoặc liên hệ HR gia hạn thời gian xác nhận.",
            )

        emp_confirmed = c["employee_confirmed_at"] is not None
        mgr_confirmed = c["manager_confirmed_at"] is not None

        if is_target_emp:
            cur.execute(
                "UPDATE contracts SET employee_confirmed_at = NOW(), employee_salary_confirmed = TRUE WHERE id = %s",
                (contract_id,),
            )
            if ar:
                cur.execute(
                    "UPDATE approval_requests SET employee_confirmed_at = NOW(), employee_salary_confirmed = TRUE WHERE id = %s",
                    (ar["id"],),
                )
            emp_confirmed = True
            write_audit_log(
                cur, user["sub"], user["role"], "EMPLOYEE_CONFIRM_CONTRACT", "contract", contract_id,
                {"contract_code": c["contract_code"], "employee_code": c["employee_code"], "salary": float(c["salary"]), "note": "Nhân sự đã xác nhận thông tin & mức lương"},
            )
        elif is_dept_mgr:
            cur.execute(
                "UPDATE contracts SET manager_confirmed_by = %s, manager_confirmed_at = NOW() WHERE id = %s",
                (user["sub"], contract_id),
            )
            if ar:
                cur.execute(
                    "UPDATE approval_requests SET manager_confirmed_by = %s, manager_confirmed_at = NOW() WHERE id = %s",
                    (user["sub"], ar["id"]),
                )
            mgr_confirmed = True
            write_audit_log(
                cur, user["sub"], user["role"], "MANAGER_CONFIRM_CONTRACT", "contract", contract_id,
                {"contract_code": c["contract_code"], "employee_code": c["employee_code"], "salary": float(c["salary"]), "note": "Trưởng phòng đã xác nhận thông tin & mức lương"},
            )

        # Kiểm tra xem phòng ban có Trưởng phòng khác nhân sự không; nếu nhân sự là trưởng phòng hoặc phòng chưa có trưởng phòng thì chỉ cần nhân sự xác nhận
        cur.execute(
            """
            SELECT COUNT(*) AS cnt FROM users
            WHERE role = 'dept_manager'
              AND department_id = %s
              AND COALESCE(is_active, TRUE) = TRUE
              AND (employee_id IS NULL OR employee_id <> %s)
            """,
            (c["department_id"], c["employee_id"]),
        )
        has_other_mgr = int(cur.fetchone()["cnt"]) > 0
        ready_for_director = emp_confirmed and (mgr_confirmed or not has_other_mgr)

        if ready_for_director:
            cur.execute("UPDATE contracts SET status = 'pending_approval' WHERE id = %s", (contract_id,))
            if ar:
                cur.execute(
                    """
                    UPDATE approval_requests
                    SET status = 'pending',
                        workflow_stage = 'director_approval',
                        required_approver_role = 'director'
                    WHERE id = %s
                    """,
                    (ar["id"],),
                )
            cur.execute("SELECT id FROM users WHERE role = 'director' AND COALESCE(is_active, TRUE) = TRUE")
            for dir_u in cur.fetchall():
                cur.execute(
                    "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                    (
                        dir_u["id"],
                        f"Trình Giám đốc duyệt HĐ {c['contract_code']} — {c['employee_code']}",
                        f"Hợp đồng {c['contract_code']} của {c['full_name']} đã được Nhân sự & Trưởng phòng xác nhận thông tin và mức lương. Chờ Ban Giám đốc phê duyệt cuối.",
                    ),
                )
            conn.commit()
            return {
                "status": "forwarded_to_director",
                "employee_confirmed": emp_confirmed,
                "manager_confirmed": mgr_confirmed,
                "message": "Đã xác nhận thông tin & mức lương! Hợp đồng đã tự động chuyển lên Ban Giám đốc phê duyệt.",
            }

        conn.commit()
        waiting_who = "Trưởng phòng" if is_target_emp else "Nhân sự"
        return {
            "status": "waiting_other_party",
            "employee_confirmed": emp_confirmed,
            "manager_confirmed": mgr_confirmed,
            "message": f"Đã ghi nhận xác nhận thông tin & mức lương. Hệ thống đang chờ {waiting_who} xác nhận nốt trước khi trình Ban Giám đốc.",
        }


@router.patch("/contracts/{contract_id}/revise")
def revise_contract_after_feedback(
    contract_id: str,
    body: ContractReviseRequest,
    user: dict[str, Any] = Depends(require_roles("hr_admin")),
):
    """HR chỉnh sửa hợp đồng sau khi nhận phản hồi ngược từ Nhân sự / Trưởng phòng và gửi lại vòng xác nhận."""
    if not body.reason.strip():
        raise HTTPException(status_code=400, detail="Bắt buộc nhập lý do / ghi chú điều chỉnh hợp đồng.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT c.*, e.employee_code, e.full_name, e.department_id
            FROM contracts c
            JOIN employees e ON e.id = c.employee_id
            WHERE c.id = %s FOR UPDATE OF c
            """,
            (contract_id,),
        )
        c = cur.fetchone()
        if not c:
            raise HTTPException(status_code=404, detail="Không tìm thấy hợp đồng.")
        if c["status"] not in ("feedback_requested", "pending_review"):
            raise HTTPException(status_code=400, detail="Chỉ được chỉnh sửa hợp đồng đang chờ phản hồi hoặc đang trong vòng xác nhận.")
        if Decimal(str(body.salary)) != Decimal(str(c["salary"])) or (
            body.base_salary_reference is not None
            and Decimal(str(body.base_salary_reference)) != Decimal(str(c["base_salary_reference"] or c["salary"]))
        ):
            raise HTTPException(status_code=403, detail="HR chỉ được sửa thông tin hợp đồng, không được thay đổi mức lương.")

        audit_req = ContractCreateRequest(
            employee_id=str(c["employee_id"]),
            contract_type=body.contract_type,
            position_id=body.position_id,
            salary=body.salary,
            base_salary_reference=body.base_salary_reference,
            valid_from=body.valid_from,
            valid_to=body.valid_to,
            is_foreign_or_elderly_exception=body.is_foreign_or_elderly_exception,
            reason=body.reason,
        )
        audit_bundle = run_contract_audit(audit_req, user)
        if not audit_bundle["audit"]["is_compliant"]:
            raise HTTPException(status_code=400, detail={"message": "Hợp đồng sau điều chỉnh vi phạm BLLĐ 2019", "violations": audit_bundle["audit"]["violations"]})

        cur.execute("SELECT value FROM system_configs WHERE key = 'contract_confirmation_hours'")
        cfg_hrs = cur.fetchone()
        default_hrs = int(float(cfg_hrs["value"])) if cfg_hrs else 48
        conf_hours = max(4, min(int(body.confirmation_hours or default_hrs), 168))
        deadline = datetime.now(timezone.utc) + timedelta(hours=conf_hours)

        cur.execute(
            """
            UPDATE contracts
            SET contract_type = %s,
                position_id = %s,
                salary = %s,
                base_salary_reference = %s,
                valid_from = %s,
                valid_to = %s,
                is_foreign_or_elderly_exception = %s,
                reason = %s,
                status = 'pending_review',
                confirmation_deadline = %s,
                employee_confirmed_at = NULL,
                employee_salary_confirmed = FALSE,
                manager_confirmed_by = NULL,
                manager_confirmed_at = NULL,
                feedback_note = NULL,
                feedback_by = NULL,
                feedback_at = NULL
            WHERE id = %s
            """,
            (
                body.contract_type, body.position_id, body.salary, body.base_salary_reference,
                body.valid_from, body.valid_to, body.is_foreign_or_elderly_exception, body.reason,
                deadline, contract_id,
            ),
        )

        payload_data = {
            "contract_code": c["contract_code"],
            "contract_type": body.contract_type,
            "position_id": body.position_id,
            "salary": body.salary,
            "base_salary_reference": body.base_salary_reference,
            "valid_from": body.valid_from.isoformat(),
            "valid_to": body.valid_to.isoformat() if body.valid_to else None,
            "reason": body.reason,
            "confirmation_hours": conf_hours,
            "confirmation_deadline": deadline.isoformat(),
        }
        cur.execute(
            """
            UPDATE approval_requests
            SET status = 'pending',
                workflow_stage = 'emp_mgr_confirm',
                required_approver_role = 'emp_and_manager',
                payload_json = %s::jsonb,
                diff_summary_json = %s::jsonb,
                legal_warnings_json = %s::jsonb,
                confirmation_deadline = %s,
                employee_confirmed_at = NULL,
                employee_salary_confirmed = FALSE,
                manager_confirmed_by = NULL,
                manager_confirmed_at = NULL,
                feedback_note = NULL,
                feedback_by = NULL,
                feedback_at = NULL
            WHERE target_entity_id = %s AND request_type IN ('contract_new', 'contract_renew')
            """,
            (
                json.dumps(payload_data, ensure_ascii=False, default=str),
                json.dumps(audit_bundle["diff"], ensure_ascii=False, default=str),
                json.dumps(audit_bundle["audit"], ensure_ascii=False, default=str),
                deadline, contract_id,
            ),
        )

        deadline_str = deadline.astimezone(timezone(timedelta(hours=7))).strftime("%H:%M %d/%m/%Y")
        cur.execute("SELECT id FROM users WHERE employee_id = %s AND COALESCE(is_active, TRUE) = TRUE", (c["employee_id"],))
        for emp_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (emp_u["id"], f"HR đã chỉnh sửa HĐ {c['contract_code']}", f"Phòng Nhân sự đã cập nhật lại hợp đồng {c['contract_code']} theo phản hồi của bạn. Vui lòng kiểm tra và xác nhận lại trước {deadline_str}."),
            )
        cur.execute(
            "SELECT id FROM users WHERE role = 'dept_manager' AND department_id = %s AND COALESCE(is_active, TRUE) = TRUE",
            (c["department_id"],),
        )
        for mgr_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (mgr_u["id"], f"HR đã cập nhật lại HĐ {c['contract_code']}", f"Hợp đồng {c['contract_code']} của {c['full_name']} đã được HR điều chỉnh. Vui lòng xác nhận lại trước {deadline_str}."),
            )

        write_audit_log(
            cur, user["sub"], user["role"], "REVISE_CONTRACT_AFTER_FEEDBACK", "contract", contract_id,
            {"contract_code": c["contract_code"], "salary": body.salary, "reason": body.reason},
        )
        conn.commit()
        return {"status": "pending_review", "confirmation_deadline": deadline.isoformat(), "message": "Đã cập nhật hợp đồng và gửi lại cho Nhân sự & Trưởng phòng xác nhận!"}


@router.post("/contracts/{contract_id}/decline-sign")
def decline_sign_contract(
    contract_id: str,
    body: DeclineSignRequest,
    user: dict[str, Any] = Depends(get_current_user),
):
    """
    Từ chối ký hợp đồng (cho cả Nhân sự và HR) — BẮT BUỘC nhập lý do.
    """
    reason = (body.reason or "").strip()
    if not reason:
        raise HTTPException(status_code=400, detail="Bắt buộc nhập lý do khi từ chối ký hợp đồng.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT c.id, c.contract_code, c.employee_id, c.status, c.employee_signed_at,
                   e.employee_code, e.full_name, e.department_id
            FROM contracts c
            JOIN employees e ON e.id = c.employee_id
            WHERE c.id = %s FOR UPDATE OF c
            """,
            (contract_id,),
        )
        c = cur.fetchone()
        if not c:
            raise HTTPException(status_code=404, detail="Không tìm thấy hợp đồng.")

        is_target_emp = bool(user.get("employee_id") and str(c["employee_id"]) == str(user.get("employee_id")))
        is_hr_or_dir = user["role"] in ("hr_admin", "director")
        if not is_target_emp and not is_hr_or_dir:
            raise HTTPException(status_code=403, detail="Chỉ Nhân sự đứng tên hợp đồng, HR hoặc Ban Giám đốc mới có quyền từ chối ký hợp đồng này.")
        if c["employee_signed_at"] is not None:
            raise HTTPException(status_code=400, detail="Hợp đồng này đã được ký điện tử hoàn tất, không thể từ chối ký.")
        if c["status"] in ("terminated", "expired", "sign_declined"):
            raise HTTPException(status_code=400, detail="Hợp đồng đã đóng hoặc đã bị từ chối ký trước đó.")

        cur.execute(
            """
            UPDATE contracts
            SET status = 'sign_declined',
                sign_declined_at = NOW(),
                sign_declined_by = %s,
                sign_decline_reason = %s
            WHERE id = %s
            """,
            (user["sub"], reason, contract_id),
        )
        cur.execute(
            """
            UPDATE approval_requests
            SET status = 'rejected',
                reject_reason = %s,
                decided_at = NOW()
            WHERE target_entity_id = %s AND status IN ('pending', 'feedback_requested')
            """,
            (f"[Từ chối ký] {reason}", contract_id),
        )

        actor_label = "Nhân sự" if is_target_emp else ("Phòng Nhân sự (HR)" if user["role"] == "hr_admin" else "Ban Giám đốc")
        noti_title = f"Từ chối ký hợp đồng {c['contract_code']}"
        noti_msg = f"{user['full_name']} ({actor_label}) đã từ chối ký hợp đồng {c['contract_code']} của {c['full_name']}. Lý do: \"{reason}\"."

        # Thông báo tới các bên liên quan
        cur.execute(
            """
            SELECT DISTINCT id FROM users
            WHERE COALESCE(is_active, TRUE) = TRUE
              AND id <> %s
              AND (
                  role IN ('hr_admin', 'director')
                  OR employee_id = %s
                  OR (role = 'dept_manager' AND department_id = %s)
              )
            """,
            (user["sub"], c["employee_id"], c["department_id"]),
        )
        for u_row in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (u_row["id"], noti_title, noti_msg),
            )

        write_audit_log(
            cur, user["sub"], user["role"], "DECLINE_SIGN_CONTRACT", "contract", contract_id,
            {"contract_code": c["contract_code"], "employee_code": c["employee_code"], "reason": reason},
        )
        conn.commit()
        return {
            "status": "sign_declined",
            "contract_id": contract_id,
            "reason": reason,
            "message": "Đã ghi nhận từ chối ký hợp đồng kèm lý do và thông báo đến các bên liên quan.",
        }


class SignContractRequest(BaseModel):
    password: str
    signature_data_url: str


class UpdateEmployeeProfileRequest(BaseModel):
    phone: str | None = None
    permanent_address: str | None = None
    bank_account: str | None = None
    email: str | None = None


@router.patch("/employees/{employee_id}")
def update_employee_admin_profile(
    employee_id: str,
    body: UpdateEmployeeProfileRequest,
    user: dict[str, Any] = Depends(require_roles("hr_admin", "director")),
):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id, employee_code FROM employees WHERE id = %s", (employee_id,))
        emp = cur.fetchone()
        if not emp:
            raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ nhân sự.")
        cur.execute(
            """
            UPDATE employees
            SET phone = COALESCE(%s, phone),
                permanent_address = COALESCE(%s, permanent_address),
                bank_account = COALESCE(%s, bank_account),
                email = COALESCE(%s, email),
                updated_at = NOW()
            WHERE id = %s
            """,
            (
                body.phone.strip() if body.phone is not None else None,
                body.permanent_address.strip() if body.permanent_address is not None else None,
                body.bank_account.strip() if body.bank_account is not None else None,
                body.email.strip().lower() if body.email is not None else None,
                employee_id,
            ),
        )
        write_audit_log(
            cur, user["sub"], user["role"], "UPDATE_EMPLOYEE_INFO", "employee", employee_id,
            {"employee_code": emp["employee_code"], "note": "Cập nhật thông tin hành chính / liên hệ"},
        )
        conn.commit()
        return {"status": "ok", "message": "Đã lưu thông tin hành chính nhân sự."}


@router.post("/contracts/{contract_id}/sign")
def sign_contract_electronic(
    contract_id: str,
    body: SignContractRequest,
    request: Request,
    user: dict[str, Any] = Depends(get_current_user),
):
    """
    Ký điện tử nội bộ xác thực kép:
    1. Chỉ chính nhân sự đứng tên hợp đồng mới được ký hợp đồng đang hiệu lực của mình.
    2. Bắt buộc xác thực lại mật khẩu đăng nhập thật (bcrypt).
    3. Thu nhận ảnh chữ ký tay từ khung vẽ Canvas và sinh mã băm toàn vẹn SHA-256 trên nội dung hợp đồng.
    """
    if not body.signature_data_url or not body.signature_data_url.startswith("data:image/png;base64,") or len(body.signature_data_url) < 200:
        raise HTTPException(status_code=400, detail="Vui lòng ký chữ ký tay trực tiếp vào khung ký trước khi xác nhận.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT password_hash FROM users WHERE id = %s", (user["sub"],))
        u_row = cur.fetchone()
        if not u_row or not verify_password(body.password, u_row["password_hash"]):
            raise HTTPException(status_code=400, detail="Mật khẩu xác nhận ký hợp đồng không chính xác.")

        cur.execute(
            """
            SELECT c.id, c.contract_code, c.employee_id, c.salary, c.valid_from, c.valid_to, c.status, c.employee_signed_at,
                   e.employee_code, e.full_name, e.national_id
            FROM contracts c
            JOIN employees e ON e.id = c.employee_id
            WHERE c.id = %s FOR UPDATE OF c
            """,
            (contract_id,),
        )
        c = cur.fetchone()
        if not c:
            raise HTTPException(status_code=404, detail="Không tìm thấy hợp đồng.")
        if str(c["employee_id"]) != user.get("employee_id"):
            raise HTTPException(status_code=403, detail="Chỉ chính nhân sự đứng tên trên hợp đồng mới được phép ký xác nhận.")
        if c["status"] != "active":
            raise HTTPException(status_code=400, detail="Chỉ hợp đồng đã được phê duyệt hiệu lực mới được ký xác nhận.")
        if c["employee_signed_at"] is not None:
            raise HTTPException(status_code=400, detail="Hợp đồng này đã được ký điện tử trước đó.")

        client_ip = request.client.host if request.client else "unknown"
        cur.execute("SELECT NOW() AS ts")
        signed_at = cur.fetchone()["ts"]

        canonical_payload = (
            f"{c['contract_code']}|{c['employee_code']}|{c['national_id']}|"
            f"{c['salary']}|{c['valid_from']}|{c['valid_to'] or 'INDEFINITE'}|{signed_at.isoformat()}"
        )
        sig_hash = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()

        cur.execute(
            """
            UPDATE contracts
            SET employee_signed_at = %s,
                signature_data_url = %s,
                signature_hash = %s,
                signer_ip = %s
            WHERE id = %s
            """,
            (signed_at, body.signature_data_url, sig_hash, client_ip, contract_id),
        )

        cur.execute("SELECT id FROM users WHERE role = 'hr_admin' AND COALESCE(is_active, TRUE) = TRUE")
        for hr_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (
                    hr_u["id"],
                    f"Nhân sự đã ký hợp đồng {c['contract_code']}",
                    f"{c['employee_code']} — {c['full_name']} vừa hoàn tất ký điện tử (SHA-256: {sig_hash[:12]}...).",
                ),
            )

        write_audit_log(
            cur, user["sub"], user["role"], "ESIGN_CONTRACT_SHA256", "contract", contract_id,
            {"contract_code": c["contract_code"], "employee_code": c["employee_code"], "signed_at": signed_at.isoformat(), "note": f"SHA-256: {sig_hash[:16]}..."},
        )
        conn.commit()
        return {
            "contract_id": contract_id,
            "employee_signed_at": signed_at.isoformat(),
            "signature_hash": sig_hash,
            "signer_ip": client_ip,
        }


class ProbationEvaluateRequest(BaseModel):
    employee_id: str
    result: str  # "pass" | "fail"
    evaluation_score: int = 85
    evaluation_note: str
    effective_date: date
    official_contract_type: str = "fixed_term"  # "fixed_term" | "indefinite"
    official_duration_months: int = 12
    official_salary: float = 0.0
    new_level_name: str | None = None


@router.post("/contracts/probation-evaluate")
def evaluate_probation_end(
    body: ProbationEvaluateRequest,
    user: dict[str, Any] = Depends(require_roles("hr_admin", "dept_manager")),
):
    """
    Bước 7: Đánh giá kết thúc thời gian thử việc & Thông báo kết quả (Điều 27 BLLĐ 2019).
    - Đạt ('pass' - Khoản 1 Điều 27): Kiểm tra hợp đồng chính thức qua Legal Engine, tạo đề xuất chuyển chính thức
      kèm sinh tự động Hợp đồng chính thức (HD-CT-xxxx) khi cấp thẩm quyền phê duyệt.
    - Không đạt ('fail' - Khoản 2 Điều 27): Chấm dứt thử việc không cần báo trước & không bồi thường;
      tự động khởi tạo Checklist thu hồi tài sản bàn giao và thông báo cho bộ phận liên quan.
    """
    if not body.evaluation_note.strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập nhận xét / kết luận đánh giá thử việc.")
    if body.result not in ("pass", "fail"):
        raise HTTPException(status_code=400, detail="Kết quả đánh giá thử việc không hợp lệ.")

    cit_d27 = get_citation_by_id("BLLD2019_D27")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT e.id, e.employee_code, e.full_name, e.department_id, e.position_id, e.level_name, e.current_status,
                   p.required_education_level
            FROM employees e
            JOIN positions p ON p.id = e.position_id
            WHERE e.id = %s
            """,
            (body.employee_id,),
        )
        emp = cur.fetchone()
        if not emp:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự.")
        if emp["current_status"] != "probation":
            raise HTTPException(status_code=400, detail="Nhân sự này hiện không ở trạng thái Đang thử việc.")

        cur.execute(
            "SELECT id, hire_date FROM employment_periods WHERE employee_id = %s AND status = 'active' ORDER BY period_number DESC LIMIT 1",
            (body.employee_id,),
        )
        period = cur.fetchone()
        if not period:
            raise HTTPException(status_code=400, detail="Không tìm thấy đợt làm việc hiện tại.")

        if body.result == "pass":
            if user["role"] == "hr_admin":
                require_recorded_salary(cur, body.employee_id, body.official_salary)
            if body.official_salary <= 0:
                raise HTTPException(status_code=400, detail="Mức lương chính thức phải lớn hơn 0 VNĐ.")
            if body.effective_date < period["hire_date"]:
                raise HTTPException(status_code=400, detail="Ngày hiệu lực chính thức không được trước ngày vào làm.")

            valid_to = (
                None
                if body.official_contract_type == "indefinite"
                else (body.effective_date + timedelta(days=body.official_duration_months * 30 - 1))
            )
            audit = audit_contract_rules(
                contract_type=body.official_contract_type,
                required_education_level=emp["required_education_level"],
                valid_from=body.effective_date,
                valid_to=valid_to,
                salary=body.official_salary,
                base_salary_reference=body.official_salary,
                prior_probation_same_job=1,
                prior_fixed_term_count=0,
            )
            if not audit["is_compliant"]:
                raise HTTPException(
                    status_code=400,
                    detail={"message": "Thông số hợp đồng chính thức vi phạm BLLĐ 2019", "violations": audit["violations"]},
                )

            cur.execute(
                "SELECT salary FROM career_movements WHERE employee_id = %s AND superseded_at IS NULL ORDER BY valid_from DESC LIMIT 1",
                (body.employee_id,),
            )
            last_mov = cur.fetchone()
            old_sal = float(last_mov["salary"]) if last_mov else 0.0
            inc_pct = round(((body.official_salary - old_sal) / old_sal) * 100, 2) if old_sal > 0 else 0.0

            cur.execute("SELECT value FROM system_configs WHERE key = 'salary_increase_threshold_pct'")
            cfg = cur.fetchone()
            threshold = float(cfg["value"]) if cfg else 15.0

            # Đảm bảo tách nhiệm vụ: nếu Trưởng phòng tự lập phiếu đánh giá thì trình lên Ban Giám đốc
            if user["role"] == "dept_manager" or inc_pct > threshold:
                required_role = "director"
            else:
                required_role = "dept_manager"

            reason_str = f"[Đạt thử việc {body.evaluation_score}/100 - Điều 27 K1] {body.evaluation_note.strip()}"
            payload = {
                "period_id": str(period["id"]),
                "movement_type": "probation_to_official",
                "department_id": str(emp["department_id"]),
                "position_id": str(emp["position_id"]),
                "level_name": (body.new_level_name or emp["level_name"] or "Junior").strip(),
                "salary": body.official_salary,
                "valid_from": body.effective_date.isoformat(),
                "is_retroactive": False,
                "reason": reason_str,
                "salary_increase_pct": inc_pct,
                "evaluation_score": body.evaluation_score,
                "official_contract_type": body.official_contract_type,
                "official_duration_months": body.official_duration_months,
            }
            cur.execute(
                """
                INSERT INTO approval_requests (request_type, target_employee_id, payload_json, required_approver_role, created_by)
                VALUES ('movement', %s, %s::jsonb, %s, %s)
                RETURNING id
                """,
                (body.employee_id, json.dumps(payload, ensure_ascii=False), required_role, user["sub"]),
            )
            req = cur.fetchone()
            write_audit_log(
                cur, user["sub"], user["role"], "EVALUATE_PROBATION_PASS", "employee", body.employee_id,
                {"employee_code": emp["employee_code"], "required_role": required_role, "salary": body.official_salary, "reason": reason_str},
            )
            conn.commit()
            return {
                "outcome": "pass",
                "approval_request_id": str(req["id"]),
                "required_approver_role": required_role,
                "citation": cit_d27,
                "message": "Đã ghi nhận kết quả ĐẠT thử việc (Điều 27 Khoản 1) và chuyển sang Hàng chờ Phê duyệt để phát hành Hợp đồng chính thức.",
            }

        # Trường hợp KHÔNG ĐẠT ('fail' - Điều 27 Khoản 2 BLLĐ 2019: không cần báo trước, không bồi thường)
        cur.execute(
            "SELECT COUNT(*) AS cnt FROM checklist_items WHERE employee_id = %s AND period_id = %s",
            (body.employee_id, period["id"]),
        )
        if int(cur.fetchone()["cnt"]) == 0:
            cur.execute("SELECT item_name, category FROM checklist_templates")
            for t in cur.fetchall():
                cur.execute(
                    "INSERT INTO checklist_items (employee_id, period_id, item_name, category) VALUES (%s, %s, %s, %s)",
                    (body.employee_id, period["id"], t["item_name"], t["category"]),
                )

        note_msg = (
            f"Nhân sự {emp['employee_code']} — {emp['full_name']} có kết quả KHÔNG ĐẠT thử việc ({body.evaluation_score}/100). "
            f"Theo Điều 27 Khoản 2 BLLĐ 2019 (0 ngày báo trước, không bồi thường), Checklist bàn giao đã được mở để thu hồi tài sản."
        )
        cur.execute("SELECT id FROM users WHERE role IN ('hr_admin', 'director')")
        for u_row in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (u_row["id"], f"Kết thúc thử việc (Không đạt): {emp['employee_code']}", note_msg),
            )

        write_audit_log(
            cur, user["sub"], user["role"], "EVALUATE_PROBATION_FAIL", "employee", body.employee_id,
            {"employee_code": emp["employee_code"], "proposed_leave_date": body.effective_date.isoformat(), "reason": body.evaluation_note.strip()},
        )
        conn.commit()
        return {
            "outcome": "fail",
            "citation": cit_d27,
            "message": "Đã ghi nhận kết quả KHÔNG ĐẠT thử việc theo Điều 27 Khoản 2 BLLĐ 2019 (hủy bỏ thỏa thuận thử việc không cần báo trước) và tự động mở Danh mục bàn giao tài sản.",
        }


@router.get("/alerts")
def get_contract_alerts(
    horizon_days: int = 30,
    sys_date: date = Depends(get_system_date),
    user: dict[str, Any] = Depends(get_current_user),
):
    """
    Cảnh báo hạn hợp đồng theo ngày thực tế & tầm nhìn cảnh báo (7 / 14 / 30 / 60 ngày tới):
    - Hợp đồng sắp hết hạn trong <= horizon_days ngày
    - Thử việc sắp đến hạn đánh giá (<= min(14, horizon_days) ngày)
    - Điều 20: Đã hết hạn xác định thời hạn nhưng trong vòng 30 ngày chưa ký mới
    """
    horizon = max(7, min(horizon_days, 180))
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT c.id, c.contract_code, c.contract_type, c.valid_from, c.valid_to,
                   e.id AS employee_id, e.employee_code, e.full_name, e.department_id, d.name AS department_name,
                   (c.valid_to - %s::date) AS days_remaining
            FROM contracts c
            JOIN employees e ON e.id = c.employee_id
            LEFT JOIN departments d ON d.id = e.department_id
            WHERE c.superseded_at IS NULL
              AND c.status = 'active'
              AND c.valid_to IS NOT NULL
              AND e.current_status <> 'resigned'
            ORDER BY c.valid_to ASC
            """,
            (sys_date,),
        )
        rows = cur.fetchall()

    if user["role"] == "employee":
        rows = [r for r in rows if str(r["employee_id"]) == user.get("employee_id")]
    elif user["role"] == "dept_manager":
        rows = [r for r in rows if str(r["department_id"]) == user.get("department_id")]

    expiring_soon = []
    probation_due = []
    dieu_20_grace = []
    for r in rows:
        days = int(r["days_remaining"])
        if 0 <= days <= horizon:
            expiring_soon.append(r)
        if r["contract_type"] == "probation" and 0 <= days <= max(14, min(horizon, 30)):
            probation_due.append(r)
        if r["contract_type"] == "fixed_term" and -30 <= days < 0:
            dieu_20_grace.append(r)

    return {
        "system_date": sys_date.isoformat(),
        "horizon_days": horizon,
        "expiring_soon": expiring_soon,
        "probation_due": probation_due,
        "dieu_20_grace": dieu_20_grace,
    }
