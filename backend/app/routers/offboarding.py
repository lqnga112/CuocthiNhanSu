import json
from datetime import date, timedelta
from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.db import get_conn, write_audit_log
from app.legal.engine import check_resignation_notice_rule
from app.security import get_current_user, require_roles
from app.services.ocr_service import summarize_rehire_risk

router = APIRouter(prefix="/api/offboarding", tags=["offboarding-rehire"])


class CheckNoticeRequest(BaseModel):
    employee_id: str
    proposed_leave_date: date
    leave_reason: str | None = None


class InitiateOffboardRequest(BaseModel):
    employee_id: str


class SubmitOffboardApprovalRequest(BaseModel):
    employee_id: str
    leave_date: date
    leave_type: str  # voluntary | terminated | unauthorized_absence
    leave_reason: str
    nda_months: int = 12


class RehireRequest(BaseModel):
    employee_id: str
    hire_date: date
    department_id: str
    position_id: str
    level_name: str
    salary: float
    reason: str


@router.post("/check-notice")
def check_notice_period(body: CheckNoticeRequest, user: dict[str, Any] = Depends(get_current_user)):
    """
    Kiểm tra thời hạn báo trước khi nghỉ việc theo Điều 35 & Điều 27 Khoản 2 BLLĐ 2019.
    """
    if user["role"] == "employee" and user.get("employee_id") != body.employee_id:
        raise HTTPException(status_code=403, detail="Chỉ được kiểm tra trên hồ sơ của chính mình")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT contract_type, valid_from, valid_to
            FROM contracts
            WHERE employee_id = %s AND superseded_at IS NULL AND status = 'active'
            ORDER BY valid_from DESC LIMIT 1
            """,
            (body.employee_id,),
        )
        c = cur.fetchone()
        ctype = c["contract_type"] if c else "probation"
        v_from = c["valid_from"] if c else None
        v_to = c["valid_to"] if c else None

    return check_resignation_notice_rule(
        contract_type=ctype,
        contract_valid_from=v_from,
        contract_valid_to=v_to,
        request_date=date.today(),
        proposed_leave_date=body.proposed_leave_date,
    )


@router.post("/employee-request")
def employee_request_resignation(body: CheckNoticeRequest, user: dict[str, Any] = Depends(get_current_user)):
    """
    Nhân viên (hoặc HR) gửi đề xuất xin nghỉ việc: kiểm tra thời hạn báo trước Điều 35/27,
    tự động khởi tạo Checklist bàn giao và gửi thông báo cho HR Admin.
    """
    if user["role"] == "employee" and user.get("employee_id") != body.employee_id:
        raise HTTPException(status_code=403, detail="Chỉ được gửi đơn xin nghỉ cho chính mình")
    if not (body.leave_reason or "").strip():
        raise HTTPException(status_code=400, detail="Vui lòng nhập lý do xin nghỉ việc")

    notice_check = check_notice_period(body, user)

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id FROM employment_periods WHERE employee_id = %s AND status = 'active' ORDER BY period_number DESC LIMIT 1", (body.employee_id,))
        period = cur.fetchone()
        if not period:
            raise HTTPException(status_code=400, detail="Không có đợt làm việc đang hoạt động")

        cur.execute("SELECT COUNT(*) AS cnt FROM checklist_items WHERE employee_id = %s AND period_id = %s", (body.employee_id, period["id"]))
        if int(cur.fetchone()["cnt"]) == 0:
            cur.execute("SELECT item_name, category FROM checklist_templates")
            for tpl in cur.fetchall():
                cur.execute(
                    "INSERT INTO checklist_items (employee_id, period_id, item_name, category, is_completed) VALUES (%s, %s, %s, %s, FALSE)",
                    (body.employee_id, period["id"], tpl["item_name"], tpl["category"]),
                )

        cur.execute("SELECT employee_code, full_name FROM employees WHERE id = %s", (body.employee_id,))
        emp = cur.fetchone()
        cur.execute("SELECT id FROM users WHERE role = 'hr_admin'")
        for hr_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (
                    hr_u["id"],
                    f"Đề xuất xin nghỉ việc: {emp['employee_code']} - {emp['full_name']}",
                    f"Ngày dự kiến nghỉ: {body.proposed_leave_date.isoformat()} ({notice_check['message']}). Lý do: {body.leave_reason}",
                ),
            )
        write_audit_log(
            cur, user["sub"], user["role"], "EMPLOYEE_RESIGNATION_REQUEST", "employee", body.employee_id,
            {
                "proposed_leave_date": body.proposed_leave_date.isoformat(),
                "leave_reason": body.leave_reason,
                "notice_check": notice_check["message"],
                "is_compliant": notice_check["is_compliant"],
            },
        )
        conn.commit()
    return {"status": "submitted", "notice_check": notice_check}


@router.post("/initiate")
def initiate_offboarding_checklist(body: InitiateOffboardRequest, user: dict[str, Any] = Depends(require_roles("hr_admin"))):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id FROM employment_periods WHERE employee_id = %s AND status = 'active' ORDER BY period_number DESC LIMIT 1", (body.employee_id,))
        period = cur.fetchone()
        if not period:
            raise HTTPException(status_code=400, detail="Nhân sự không có đợt làm việc đang hoạt động.")

        cur.execute("SELECT COUNT(*) AS cnt FROM checklist_items WHERE employee_id = %s AND period_id = %s", (body.employee_id, period["id"]))
        if int(cur.fetchone()["cnt"]) == 0:
            cur.execute("SELECT item_name, category FROM checklist_templates")
            templates = cur.fetchall()
            for tpl in templates:
                cur.execute(
                    """
                    INSERT INTO checklist_items (employee_id, period_id, item_name, category, is_completed)
                    VALUES (%s, %s, %s, %s, FALSE)
                    """,
                    (body.employee_id, period["id"], tpl["item_name"], tpl["category"]),
                )
        cur.execute("SELECT * FROM checklist_items WHERE employee_id = %s AND period_id = %s ORDER BY category, item_name", (body.employee_id, period["id"]))
        items = cur.fetchall()
        write_audit_log(cur, user["sub"], user["role"], "INITIATE_OFFBOARDING_CHECKLIST", "employee", body.employee_id, {})
        conn.commit()
        return {"period_id": str(period["id"]), "items": items}


@router.patch("/checklist/{item_id}")
def toggle_checklist_item(item_id: str, is_completed: bool, user: dict[str, Any] = Depends(require_roles("hr_admin"))):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            UPDATE checklist_items
            SET is_completed = %s,
                completed_by = CASE WHEN %s THEN %s::uuid ELSE NULL END,
                completed_at = CASE WHEN %s THEN NOW() ELSE NULL END
            WHERE id = %s
            RETURNING *
            """,
            (is_completed, is_completed, user["sub"], is_completed, item_id),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy mục checklist")
        conn.commit()
        return row


@router.post("/submit-approval")
def submit_offboarding_approval(body: SubmitOffboardApprovalRequest, user: dict[str, Any] = Depends(require_roles("hr_admin"))):
    if not body.leave_reason.strip():
        raise HTTPException(status_code=400, detail="Bắt buộc nhập lý do nghỉ việc")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id, hire_date FROM employment_periods WHERE employee_id = %s AND status = 'active' ORDER BY period_number DESC LIMIT 1", (body.employee_id,))
        period = cur.fetchone()
        if not period:
            raise HTTPException(status_code=400, detail="Nhân sự không có đợt làm việc đang hoạt động.")
        if body.leave_date < period["hire_date"]:
            raise HTTPException(status_code=400, detail="Ngày nghỉ việc không được nhỏ hơn ngày vào làm.")

        cur.execute("SELECT item_name, is_completed FROM checklist_items WHERE employee_id = %s AND period_id = %s", (body.employee_id, period["id"]))
        items = cur.fetchall()
        if not items or any(not it["is_completed"] for it in items):
            raise HTTPException(status_code=400, detail="Phải hoàn tất 100% Checklist bàn giao tài sản trước khi trình duyệt nghỉ việc.")

        cur.execute(
            """
            SELECT p.is_management_role FROM employees e
            JOIN positions p ON p.id = e.position_id
            WHERE e.id = %s
            """,
            (body.employee_id,),
        )
        pos = cur.fetchone()
        required_role = "director" if (pos and pos["is_management_role"]) else "dept_manager"

        payload = {
            "period_id": str(period["id"]),
            "leave_date": body.leave_date.isoformat(),
            "leave_type": body.leave_type,
            "leave_reason": body.leave_reason,
            "nda_months": body.nda_months,
        }
        cur.execute(
            """
            INSERT INTO approval_requests (request_type, target_employee_id, payload_json, required_approver_role, created_by)
            VALUES ('offboarding', %s, %s::jsonb, %s, %s)
            RETURNING id
            """,
            (body.employee_id, json.dumps(payload, ensure_ascii=False), required_role, user["sub"]),
        )
        req = cur.fetchone()
        write_audit_log(cur, user["sub"], user["role"], "SUBMIT_OFFBOARDING", "employee", body.employee_id, payload)
        conn.commit()
        return {"approval_request_id": str(req["id"]), "required_approver_role": required_role}


@router.get("/rehire-risk/{employee_id}")
def check_rehire_risk(employee_id: str, user: dict[str, Any] = Depends(require_roles("hr_admin", "dept_manager", "director"))):
    """
    Các cờ rủi ro ('nghỉ ngang', NDA còn hiệu lực, tài sản chưa thu hồi) do code tính.
    AI chỉ viết tóm tắt và chỉ mang tính tham khảo.
    """
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM employment_periods WHERE employee_id = %s ORDER BY period_number DESC", (employee_id,))
        periods = cur.fetchall()

        unauthorized_absence = any(p["leave_type"] == "unauthorized_absence" for p in periods)

        cur.execute("SELECT * FROM nda_tracking WHERE employee_id = %s AND status = 'active' AND end_date >= CURRENT_DATE", (employee_id,))
        active_nda = len(cur.fetchall()) > 0

        cur.execute("SELECT item_name FROM checklist_items WHERE employee_id = %s AND is_completed = FALSE", (employee_id,))
        unreturned = [r["item_name"] for r in cur.fetchall()]

        flags = {
            "unauthorized_absence": unauthorized_absence,
            "active_nda": active_nda,
            "unreturned_assets": unreturned,
        }
        ai_summary = summarize_rehire_risk(flags)
        return {"flags": flags, "ai_summary": ai_summary, "advisory_only": True}


@router.post("/rehire")
def submit_rehire(body: RehireRequest, user: dict[str, Any] = Depends(require_roles("dept_manager"))):
    if user.get("employee_id") and str(user["employee_id"]) == body.employee_id:
        raise HTTPException(status_code=403, detail="Không được tự đề xuất tái tuyển dụng cho chính mình.")
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT current_status FROM employees WHERE id = %s", (body.employee_id,))
        emp = cur.fetchone()
        if not emp:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự")
        if emp["current_status"] != "resigned":
            raise HTTPException(status_code=400, detail="Chỉ tuyển lại được nhân sự đang ở trạng thái đã nghỉ việc (resigned).")
        if str(body.department_id) != str(user.get("department_id")):
            raise HTTPException(status_code=403, detail="Trưởng phòng chỉ được đề xuất tái tuyển dụng vào phòng ban mình quản lý.")
        if body.salary <= 0:
            raise HTTPException(status_code=400, detail="Mức lương đề xuất phải lớn hơn 0 VNĐ.")

        risk = check_rehire_risk(body.employee_id, user)
        payload = {
            "hire_date": body.hire_date.isoformat(),
            "department_id": body.department_id,
            "position_id": body.position_id,
            "level_name": body.level_name,
            "salary": body.salary,
            "reason": body.reason,
            "rehire_risk": risk,
        }
        cur.execute(
            """
            INSERT INTO approval_requests (request_type, target_employee_id, payload_json, legal_warnings_json, required_approver_role, created_by)
            VALUES ('rehire', %s, %s::jsonb, %s::jsonb, 'director', %s)
            RETURNING id
            """,
            (body.employee_id, json.dumps(payload, ensure_ascii=False), json.dumps(risk, ensure_ascii=False), user["sub"]),
        )
        req = cur.fetchone()
        write_audit_log(cur, user["sub"], user["role"], "PROPOSE_REHIRE", "employee", body.employee_id, payload)
        conn.commit()
        return {"approval_request_id": str(req["id"]), "rehire_risk": risk}
