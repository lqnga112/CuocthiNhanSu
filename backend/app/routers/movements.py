import json
from datetime import date
from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.db import get_conn, write_audit_log
from app.security import require_roles

router = APIRouter(prefix="/api/movements", tags=["movements"])


class MovementCreateRequest(BaseModel):
    employee_id: str
    movement_type: str  # probation_to_official | transfer | promotion | retroactive_fix
    department_id: str
    position_id: str
    level_name: str
    salary: float
    valid_from: date
    is_retroactive: bool = False
    reason: str


@router.post("")
def propose_movement(body: MovementCreateRequest, user: dict[str, Any] = Depends(require_roles("hr_admin"))):
    if not body.reason.strip():
        raise HTTPException(status_code=400, detail="Mọi thay đổi quá trình công tác bắt buộc phải có lý do.")
    if body.is_retroactive and body.valid_from > date.today():
        raise HTTPException(status_code=400, detail="Sửa hồi tố phải có ngày hiệu lực trong quá khứ hoặc hiện tại.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id, hire_date FROM employment_periods WHERE employee_id = %s AND status = 'active' ORDER BY period_number DESC LIMIT 1", (body.employee_id,))
        period = cur.fetchone()
        if not period:
            raise HTTPException(status_code=400, detail="Nhân sự không có đợt làm việc đang hoạt động.")
        if body.valid_from < period["hire_date"]:
            raise HTTPException(status_code=400, detail=f"Ngày hiệu lực ({body.valid_from}) không được sớm hơn ngày vào làm ({period['hire_date']}).")

        # Kiểm tra ngưỡng lương & role duyệt
        cur.execute("SELECT salary FROM career_movements WHERE employee_id = %s AND superseded_at IS NULL ORDER BY valid_from DESC LIMIT 1", (body.employee_id,))
        last_mov = cur.fetchone()
        old_salary = float(last_mov["salary"]) if last_mov else 0.0
        inc_pct = round(((body.salary - old_salary) / old_salary) * 100, 2) if old_salary > 0 else 0.0

        cur.execute("SELECT value FROM system_configs WHERE key = 'salary_increase_threshold_pct'")
        cfg = cur.fetchone()
        threshold = float(cfg["value"]) if cfg else 15.0

        required_role = "director" if (body.is_retroactive or inc_pct > threshold) else "dept_manager"
        req_type = "retroactive_fix" if body.is_retroactive else "movement"

        payload = {
            "period_id": str(period["id"]),
            "movement_type": body.movement_type,
            "department_id": body.department_id,
            "position_id": body.position_id,
            "level_name": body.level_name,
            "salary": body.salary,
            "valid_from": body.valid_from.isoformat(),
            "is_retroactive": body.is_retroactive,
            "reason": body.reason,
            "salary_increase_pct": inc_pct,
        }

        cur.execute(
            """
            INSERT INTO approval_requests (request_type, target_employee_id, payload_json, required_approver_role, created_by)
            VALUES (%s, %s, %s::jsonb, %s, %s)
            RETURNING id
            """,
            (req_type, body.employee_id, json.dumps(payload, ensure_ascii=False), required_role, user["sub"]),
        )
        req = cur.fetchone()
        write_audit_log(cur, user["sub"], user["role"], "PROPOSE_MOVEMENT", "approval_request", str(req["id"]), payload)
        conn.commit()
        return {"approval_request_id": str(req["id"]), "required_approver_role": required_role}
