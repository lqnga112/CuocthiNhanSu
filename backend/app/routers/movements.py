import json
from datetime import date
from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.db import get_conn, write_audit_log
from app.security import get_current_user, get_system_date, require_roles

router = APIRouter(prefix="/api/movements", tags=["movements"])


@router.get("/salary-suggestion")
def suggest_salary(
    position_id: str,
    level_name: str = "Middle",
    employee_id: str | None = None,
    user: dict[str, Any] = Depends(get_current_user),
):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT id, code, title, required_education_level, is_management_role FROM positions WHERE id = %s",
            (position_id,),
        )
        pos = cur.fetchone()
        if not pos:
            raise HTTPException(status_code=404, detail="Không tìm thấy vị trí công việc")

        tier = pos["required_education_level"]
        is_mgr = bool(pos["is_management_role"])
        if tier == "manager_statutory":
            base = 45_000_000
        elif is_mgr:
            base = 30_000_000
        elif tier == "college_plus":
            base = 18_000_000
        elif tier == "vocational":
            base = 11_000_000
        else:
            base = 8_500_000

        lvl = (level_name or "Middle").strip().lower()
        lvl_mult = 1.0
        if any(k in lvl for k in ("intern", "fresher", "thực tập")):
            lvl_mult = 0.65
        elif any(k in lvl for k in ("junior", "staff")):
            lvl_mult = 0.85
        elif any(k in lvl for k in ("senior",)):
            lvl_mult = 1.35
        elif any(k in lvl for k in ("lead", "principal", "expert")):
            lvl_mult = 1.65
        elif any(k in lvl for k in ("manager", "trưởng")):
            lvl_mult = 1.15 if is_mgr else 1.45
        elif any(k in lvl for k in ("c-level", "director", "giám đốc")):
            lvl_mult = 1.35 if tier == "manager_statutory" else 1.6

        tenure_months = 0
        tenure_label = "Nhân sự mới (0 tháng)"
        if employee_id:
            sys_date = get_system_date(cur)
            cur.execute(
                "SELECT MIN(hire_date) AS first_hire FROM employment_periods WHERE employee_id = %s",
                (employee_id,),
            )
            row = cur.fetchone()
            if row and row["first_hire"]:
                fh = row["first_hire"]
                tenure_months = max(0, (sys_date.year - fh.year) * 12 + (sys_date.month - fh.month))
                yrs, mos = divmod(tenure_months, 12)
                if yrs > 0 and mos > 0:
                    tenure_label = f"{yrs} năm {mos} tháng"
                elif yrs > 0:
                    tenure_label = f"{yrs} năm"
                else:
                    tenure_label = f"{mos} tháng"

        full_years = tenure_months // 12
        seniority_bonus_pct = min(full_years * 4, 24)  # +4% mỗi năm thâm niên, tối đa +24%
        raw_rec = base * lvl_mult * (1 + seniority_bonus_pct / 100.0)
        recommended = int(round(raw_rec / 500_000) * 500_000)
        min_sal = int(round((recommended * 0.85) / 500_000) * 500_000)
        max_sal = int(round((recommended * 1.25) / 500_000) * 500_000)

        return {
            "position_title": pos["title"],
            "level_name": level_name,
            "tenure_months": tenure_months,
            "tenure_label": tenure_label,
            "seniority_bonus_pct": seniority_bonus_pct,
            "min_salary": min_sal,
            "recommended_salary": recommended,
            "max_salary": max_sal,
            "explanation": f"Đề xuất dựa trên vị trí {pos['title']}, cấp bậc {level_name} và thâm niên {tenure_label} (+{seniority_bonus_pct}% phụ cấp thâm niên).",
        }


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

        # Kiểm tra lịch sử làm việc trước đó, ngưỡng lương & role duyệt
        cur.execute(
            """
            SELECT department_id, position_id, level_name, salary, valid_from
            FROM career_movements
            WHERE employee_id = %s AND superseded_at IS NULL
            ORDER BY valid_from DESC, recorded_at DESC
            LIMIT 1
            """,
            (body.employee_id,),
        )
        last_mov = cur.fetchone()
        if not last_mov and body.movement_type in ("transfer", "promotion"):
            raise HTTPException(
                status_code=400,
                detail="Nhân sự phải có lịch sử làm việc (mốc tiếp nhận ban đầu) trước khi thực hiện điều chuyển hoặc bổ nhiệm.",
            )
        if body.movement_type == "transfer" and last_mov and str(last_mov["department_id"]) == body.department_id:
            raise HTTPException(
                status_code=400,
                detail="Điều chuyển phòng ban yêu cầu chọn phòng ban mới khác với phòng ban hiện tại. Nếu giữ nguyên phòng ban, vui lòng chọn 'Bổ nhiệm / Thăng cấp'.",
            )
        if not body.is_retroactive and last_mov and body.valid_from <= last_mov["valid_from"]:
            raise HTTPException(
                status_code=400,
                detail=f"Ngày hiệu lực ({body.valid_from}) phải sau ngày bắt đầu công tác hiện tại ({last_mov['valid_from']}) để bảo toàn lịch sử trước đó (trừ trường hợp Sửa hồi tố).",
            )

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
            "from_department_id": str(last_mov["department_id"]) if last_mov else None,
            "from_position_id": str(last_mov["position_id"]) if last_mov else None,
            "from_level_name": last_mov["level_name"] if last_mov else None,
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


class SalaryProposalRequest(BaseModel):
    employee_id: str
    proposed_salary: float
    effective_date: date
    new_level_name: str | None = None
    reason: str


@router.post("/salary-proposal")
def dept_manager_propose_salary(
    body: SalaryProposalRequest,
    user: dict[str, Any] = Depends(require_roles("dept_manager")),
):
    """
    Luồng 3 cấp: Trưởng phòng đề xuất lương -> Ban Giám đốc phê duyệt -> Thả xuống HR đồng ý & ban hành.
    """
    if not body.reason.strip():
        raise HTTPException(status_code=400, detail="Bắt buộc nhập lý do đề xuất điều chỉnh lương.")
    if body.proposed_salary <= 0:
        raise HTTPException(status_code=400, detail="Mức lương đề xuất phải lớn hơn 0 VNĐ.")
    if user.get("employee_id") and str(user.get("employee_id")) == body.employee_id:
        raise HTTPException(status_code=403, detail="Vi phạm tách nhiệm vụ: Không được tự đề xuất tăng lương cho chính mình.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT id, employee_code, full_name, department_id, position_id, level_name, current_status FROM employees WHERE id = %s",
            (body.employee_id,),
        )
        emp = cur.fetchone()
        if not emp:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự.")
        if emp["current_status"] == "resigned":
            raise HTTPException(status_code=400, detail="Không thể đề xuất lương cho nhân sự đã nghỉ việc.")
        if str(emp["department_id"]) != str(user.get("department_id")):
            raise HTTPException(status_code=403, detail="Trưởng phòng chỉ được đề xuất lương cho nhân sự thuộc phòng ban mình quản lý.")

        cur.execute(
            "SELECT id, hire_date FROM employment_periods WHERE employee_id = %s AND status = 'active' ORDER BY period_number DESC LIMIT 1",
            (body.employee_id,),
        )
        period = cur.fetchone()
        if not period:
            raise HTTPException(status_code=400, detail="Nhân sự không có đợt làm việc đang hoạt động.")
        if body.effective_date < period["hire_date"]:
            raise HTTPException(status_code=400, detail=f"Ngày hiệu lực ({body.effective_date}) không được sớm hơn ngày vào làm ({period['hire_date']}).")

        cur.execute(
            """
            SELECT salary, valid_from FROM career_movements
            WHERE employee_id = %s AND superseded_at IS NULL
            ORDER BY valid_from DESC, recorded_at DESC LIMIT 1
            """,
            (body.employee_id,),
        )
        last_mov = cur.fetchone()
        old_salary = float(last_mov["salary"]) if last_mov else 0.0
        inc_pct = round(((body.proposed_salary - old_salary) / old_salary) * 100, 2) if old_salary > 0 else 0.0

        level_name = (body.new_level_name or emp["level_name"] or "Middle").strip()
        payload = {
            "period_id": str(period["id"]),
            "movement_type": "promotion",
            "department_id": str(emp["department_id"]),
            "position_id": str(emp["position_id"]),
            "level_name": level_name,
            "old_salary": old_salary,
            "salary": body.proposed_salary,
            "salary_increase_pct": inc_pct,
            "valid_from": body.effective_date.isoformat(),
            "is_retroactive": False,
            "reason": body.reason.strip(),
            "proposed_by_role": "dept_manager",
        }

        cur.execute(
            """
            INSERT INTO approval_requests (
                request_type, target_employee_id, payload_json,
                required_approver_role, workflow_stage, created_by
            )
            VALUES ('salary_proposal', %s, %s::jsonb, 'director', 'director_approval', %s)
            RETURNING id
            """,
            (body.employee_id, json.dumps(payload, ensure_ascii=False), user["sub"]),
        )
        req = cur.fetchone()

        new_sal_str = f"{int(body.proposed_salary):,} VNĐ".replace(",", ".")
        old_sal_str = f"{int(old_salary):,} VNĐ".replace(",", ".") if old_salary > 0 else "N/A"
        cur.execute("SELECT id FROM users WHERE role = 'director' AND COALESCE(is_active, TRUE) = TRUE")
        for dir_u in cur.fetchall():
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (
                    dir_u["id"],
                    f"Đề xuất lương từ Trưởng phòng: {emp['employee_code']}",
                    f"Trưởng phòng {user['full_name']} đề xuất điều chỉnh lương cho {emp['full_name']} từ {old_sal_str} lên {new_sal_str} ({inc_pct:+.1f}%). Sau khi Giám đốc duyệt sẽ chuyển xuống HR xác nhận.",
                ),
            )

        write_audit_log(
            cur, user["sub"], user["role"], "PROPOSE_SALARY_ADJUSTMENT", "approval_request", str(req["id"]),
            {"employee_code": emp["employee_code"], "old_salary": old_salary, "salary": body.proposed_salary, "reason": body.reason.strip()},
        )
        conn.commit()
        return {
            "approval_request_id": str(req["id"]),
            "required_approver_role": "director",
            "workflow_stage": "director_approval",
            "message": "Đã gửi đề xuất điều chỉnh lương lên Ban Giám đốc phê duyệt. Sau khi Giám đốc duyệt sẽ chuyển xuống Phòng Nhân sự (HR) xác nhận.",
        }
