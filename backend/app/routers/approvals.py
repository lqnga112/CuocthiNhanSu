from datetime import date, timedelta
from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.config import settings
from app.db import get_conn, write_audit_log
from app.legal.engine import load_rulebook
from app.security import get_current_user, require_roles

router = APIRouter(prefix="/api", tags=["approvals-audit"])

REQUEST_TYPE_VI = {
    "contract_new": "Cấp mới Hợp đồng",
    "contract_renew": "Gia hạn Hợp đồng",
    "movement": "Điều chuyển / Bổ nhiệm",
    "salary_proposal": "Đề xuất điều chỉnh lương",
    "retroactive_fix": "Điều chỉnh hồi tố",
    "offboarding": "Chấm dứt HĐLĐ",
    "rehire": "Tuyển dụng lại",
}


def _next_contract_code(cur, prefix: str) -> str:
    cur.execute("SELECT COUNT(*) AS cnt FROM contracts")
    seq = int(cur.fetchone()["cnt"]) + 1
    while True:
        candidate = f"{prefix}-{seq:04d}"
        cur.execute("SELECT 1 FROM contracts WHERE contract_code = %s", (candidate,))
        if not cur.fetchone():
            return candidate
        seq += 1


def _close_overlapping_active_contracts(cur, emp_id: str, vf: date, exclude_id: str | None = None):
    """
    Đảm bảo tính toàn vẹn Bitemporal trên bảng contracts:
    - Bản ghi có valid_from >= vf: đánh dấu superseded_at = NOW() (tránh lỗi daterange âm khi trùng ngày/hồi tố).
    - Bản ghi có valid_from < vf và còn hiệu lực qua vf: đóng mốc tại (vf - 1) và chuyển sang 'expired' để bảo toàn lịch sử Time Travel.
    """
    if exclude_id:
        cur.execute(
            """
            UPDATE contracts
            SET superseded_at = NOW()
            WHERE employee_id = %s AND id <> %s AND superseded_at IS NULL AND status = 'active'
              AND valid_from >= %s::date
            """,
            (emp_id, exclude_id, vf),
        )
        cur.execute(
            """
            UPDATE contracts
            SET valid_to = (%s::date - 1), status = 'expired'
            WHERE employee_id = %s AND id <> %s AND superseded_at IS NULL AND status = 'active'
              AND valid_from < %s::date AND (valid_to IS NULL OR valid_to >= %s::date)
            """,
            (vf, emp_id, exclude_id, vf, vf),
        )
    else:
        cur.execute(
            """
            UPDATE contracts
            SET superseded_at = NOW()
            WHERE employee_id = %s AND superseded_at IS NULL AND status = 'active'
              AND valid_from >= %s::date
            """,
            (emp_id, vf),
        )
        cur.execute(
            """
            UPDATE contracts
            SET valid_to = (%s::date - 1), status = 'expired'
            WHERE employee_id = %s AND superseded_at IS NULL AND status = 'active'
              AND valid_from < %s::date AND (valid_to IS NULL OR valid_to >= %s::date)
            """,
            (vf, emp_id, vf, vf),
        )


class DecideRequest(BaseModel):
    decision: str  # approved | rejected
    reject_reason: str | None = None


@router.get("/approvals")
def list_approvals(user: dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT ar.*, e.employee_code, e.full_name AS employee_name, e.department_id AS employee_dept_id,
                   u_cr.full_name AS created_by_name, u_cr.role AS created_by_role,
                   u_ap.full_name AS approved_by_name,
                   u_mgr.full_name AS manager_confirmed_by_name,
                   u_dir.full_name AS director_approved_by_name,
                   u_hr.full_name AS hr_confirmed_by_name,
                   u_fb.full_name AS feedback_by_name
            FROM approval_requests ar
            JOIN employees e ON e.id = ar.target_employee_id
            JOIN users u_cr ON u_cr.id = ar.created_by
            LEFT JOIN users u_ap ON u_ap.id = ar.approved_by
            LEFT JOIN users u_mgr ON u_mgr.id = ar.manager_confirmed_by
            LEFT JOIN users u_dir ON u_dir.id = ar.director_approved_by
            LEFT JOIN users u_hr ON u_hr.id = ar.hr_confirmed_by
            LEFT JOIN users u_fb ON u_fb.id = ar.feedback_by
            ORDER BY CASE WHEN ar.status IN ('pending', 'feedback_requested') THEN 0 ELSE 1 END, ar.created_at DESC
            """
        )
        rows = cur.fetchall()
        if user["role"] == "dept_manager":
            rows = [r for r in rows if str(r["employee_dept_id"]) == user.get("department_id")]
        elif user["role"] == "employee":
            rows = [r for r in rows if str(r["target_employee_id"]) == user.get("employee_id")]
        return rows


@router.post("/approvals/{request_id}/decide")
def decide_approval(request_id: str, body: DecideRequest, user: dict[str, Any] = Depends(require_roles("dept_manager", "director", "hr_admin"))):
    if body.decision not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="decision phải là 'approved' hoặc 'rejected'")
    if body.decision == "rejected" and not (body.reject_reason or "").strip():
        raise HTTPException(status_code=400, detail="Bắt buộc nhập lý do khi từ chối")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT ar.*, e.department_id AS employee_dept_id, e.employee_code, e.full_name AS employee_name
            FROM approval_requests ar
            JOIN employees e ON e.id = ar.target_employee_id
            WHERE ar.id = %s FOR UPDATE OF ar
            """,
            (request_id,),
        )
        req = cur.fetchone()
        if not req:
            raise HTTPException(status_code=404, detail="Không tìm thấy yêu cầu phê duyệt")
        if req["status"] != "pending":
            raise HTTPException(status_code=400, detail="Yêu cầu này đã được xử lý hoặc đang chờ HR chỉnh sửa theo phản hồi")

        # Quy tắc tách nhiệm vụ: người duyệt != người tạo != đối tượng của quyết định
        if str(req["created_by"]) == user["sub"]:
            raise HTTPException(status_code=403, detail="Vi phạm tách nhiệm vụ: Người duyệt không được là người tạo yêu cầu.")
        if user.get("employee_id") and str(req["target_employee_id"]) == user.get("employee_id"):
            raise HTTPException(status_code=403, detail="Vi phạm tách nhiệm vụ: Không được tự duyệt quyết định của chính mình.")

        if req.get("workflow_stage") == "emp_mgr_confirm" or req["required_approver_role"] == "emp_and_manager":
            raise HTTPException(
                status_code=400,
                detail="Hợp đồng đang ở bước Nhân sự & Trưởng phòng xác nhận thông tin và mức lương trước khi trình Ban Giám đốc.",
            )

        if req["required_approver_role"] == "director" and user["role"] != "director":
            raise HTTPException(status_code=403, detail="Yêu cầu này cần Ban Giám đốc phê duyệt.")
        if req["required_approver_role"] == "hr_admin" and user["role"] != "hr_admin":
            raise HTTPException(status_code=403, detail="Yêu cầu này đã được Ban Giám đốc duyệt và đang chờ Phòng Nhân sự (HR) xác nhận đồng ý.")
        if req["required_approver_role"] == "dept_manager" and user["role"] not in ("dept_manager", "director"):
            raise HTTPException(status_code=403, detail="Yêu cầu này cần Trưởng phòng hoặc Ban Giám đốc phê duyệt.")
        if user["role"] == "dept_manager" and str(req["employee_dept_id"]) != user.get("department_id"):
            raise HTTPException(status_code=403, detail="Dept Manager chỉ được duyệt nhân sự thuộc phòng ban mình.")

        if body.decision == "rejected":
            cur.execute(
                "UPDATE approval_requests SET status='rejected', approved_by=%s, reject_reason=%s, decided_at=NOW() WHERE id=%s",
                (user["sub"], body.reject_reason.strip(), request_id),
            )
            if req["request_type"] in ("contract_new", "contract_renew") and req["target_entity_id"]:
                cur.execute(
                    "UPDATE contracts SET status='terminated', sign_decline_reason=%s WHERE id=%s",
                    (body.reject_reason.strip(), req["target_entity_id"]),
                )
            # Thông báo cho người tạo (và Giám đốc nếu HR từ chối sau khi Giám đốc đã duyệt)
            noti_targets = {str(req["created_by"])}
            if req.get("director_approved_by"):
                noti_targets.add(str(req["director_approved_by"]))
            rtype_label = REQUEST_TYPE_VI.get(req["request_type"], "Yêu cầu nhân sự")
            for uid in noti_targets:
                if uid != user["sub"]:
                    cur.execute(
                        "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                        (
                            uid,
                            f"Đã từ chối: {rtype_label}",
                            f"{user['full_name']} đã từ chối {rtype_label.lower()} cho {req['employee_code']} — {req['employee_name']}. Lý do: \"{body.reject_reason.strip()}\".",
                        ),
                    )
            write_audit_log(cur, user["sub"], user["role"], "REJECT_REQUEST", "approval_request", request_id, {"reason": body.reject_reason.strip()})
            conn.commit()
            return {"status": "rejected"}

        # APPROVED: Kiểm tra bước trung gian của luồng Đề xuất lương 3 cấp (Trưởng phòng -> Giám đốc -> HR)
        payload = req["payload_json"]
        emp_id = str(req["target_employee_id"])
        rtype = req["request_type"]
        emp_label = f"{req['employee_code']} — {req['employee_name']}"
        rtype_label = REQUEST_TYPE_VI.get(rtype, "Quyết định nhân sự")

        if rtype == "salary_proposal" and req.get("workflow_stage") == "director_approval" and user["role"] == "director":
            cur.execute(
                """
                UPDATE approval_requests
                SET director_approved_by = %s,
                    director_approved_at = NOW(),
                    required_approver_role = 'hr_admin',
                    workflow_stage = 'hr_confirm',
                    status = 'pending'
                WHERE id = %s
                """,
                (user["sub"], request_id),
            )
            sal_str = f"{int(payload.get('salary') or 0):,} VNĐ".replace(",", ".")
            cur.execute("SELECT id FROM users WHERE role = 'hr_admin' AND COALESCE(is_active, TRUE) = TRUE")
            for hr_u in cur.fetchall():
                cur.execute(
                    "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                    (
                        hr_u["id"],
                        f"Giám đốc đã duyệt đề xuất lương ({req['employee_code']}) — Chờ HR đồng ý",
                        f"Ban Giám đốc ({user['full_name']}) đã duyệt đề xuất điều chỉnh lương {sal_str} cho {emp_label}. Đề xuất đã thả xuống Phòng Nhân sự (HR) xác nhận đồng ý & ban hành Phụ lục.",
                    ),
                )
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (
                    req["created_by"],
                    f"Giám đốc đã duyệt đề xuất lương ({req['employee_code']})",
                    f"Ban Giám đốc đã duyệt đề xuất lương cho {emp_label} và chuyển xuống Phòng Nhân sự (HR) xác nhận bước cuối.",
                ),
            )
            write_audit_log(
                cur, user["sub"], user["role"], "DIRECTOR_APPROVE_SALARY_PROPOSAL", "approval_request", request_id,
                {"employee_code": req["employee_code"], "salary": payload.get("salary"), "note": "Giám đốc duyệt -> chuyển xuống HR xác nhận"},
            )
            conn.commit()
            return {
                "status": "forwarded_to_hr",
                "next_approver_role": "hr_admin",
                "message": "Ban Giám đốc đã phê duyệt! Yêu cầu đã được thả xuống Phòng Nhân sự (HR) xác nhận đồng ý.",
            }

        # Thực thi cuối cùng trong 1 Postgres Transaction
        if rtype in ("contract_new", "contract_renew"):
            cid = str(req["target_entity_id"])
            cur.execute("SELECT contract_code, valid_from, contract_type, position_id FROM contracts WHERE id = %s", (cid,))
            new_c = cur.fetchone()
            _close_overlapping_active_contracts(cur, emp_id, new_c["valid_from"], exclude_id=cid)
            cur.execute("UPDATE contracts SET status = 'active' WHERE id = %s", (cid,))
            new_emp_status = "probation" if new_c["contract_type"] == "probation" else "active"
            cur.execute("UPDATE employees SET current_status = %s, position_id = %s, updated_at = NOW() WHERE id = %s", (new_emp_status, new_c["position_id"], emp_id))

        elif rtype in ("movement", "retroactive_fix", "salary_proposal"):
            vf = date.fromisoformat(payload["valid_from"])
            # 1. Đóng / supersede các mốc career_movements chồng lấn một cách an toàn cho daterange
            cur.execute(
                """
                UPDATE career_movements
                SET superseded_at = NOW()
                WHERE employee_id = %s AND superseded_at IS NULL AND valid_from >= %s::date
                """,
                (emp_id, vf),
            )
            cur.execute(
                """
                UPDATE career_movements
                SET valid_to = (%s::date - 1)
                WHERE employee_id = %s AND superseded_at IS NULL
                  AND valid_from < %s::date AND (valid_to IS NULL OR valid_to >= %s::date)
                """,
                (vf, emp_id, vf, vf),
            )
            cur.execute(
                """
                INSERT INTO career_movements (
                    employee_id, period_id, movement_type, department_id, position_id,
                    level_name, salary, valid_from, is_retroactive, reason, created_by
                )
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                RETURNING id
                """,
                (
                    emp_id, payload["period_id"], payload.get("movement_type", "promotion"),
                    payload["department_id"], payload["position_id"], payload["level_name"],
                    payload["salary"], vf, payload.get("is_retroactive", False),
                    payload["reason"], req["created_by"],
                ),
            )

            # Lấy hợp đồng active hiện tại trước khi đóng để kế thừa thời hạn cho Phụ lục (PL-)
            cur.execute(
                """
                SELECT contract_code, contract_type, valid_to, is_foreign_or_elderly_exception
                FROM contracts
                WHERE employee_id = %s AND superseded_at IS NULL AND status = 'active'
                ORDER BY valid_from DESC LIMIT 1
                """,
                (emp_id,),
            )
            prev_active_contract = cur.fetchone()

            if payload.get("movement_type") == "probation_to_official":
                cur.execute(
                    "UPDATE employees SET department_id=%s, position_id=%s, level_name=%s, current_status='active', updated_at=NOW() WHERE id=%s",
                    (payload["department_id"], payload["position_id"], payload["level_name"], emp_id),
                )
                _close_overlapping_active_contracts(cur, emp_id, vf)
                off_ctype = payload.get("official_contract_type") or "fixed_term"
                off_months = int(payload.get("official_duration_months") or 12)
                off_valid_to = None if off_ctype == "indefinite" else (vf + timedelta(days=min(off_months * 30, 1095) - 1))
                new_ccode = _next_contract_code(cur, "HD-CT")
                cur.execute(
                    """
                    INSERT INTO contracts (
                        employee_id, period_id, contract_code, contract_type, position_id,
                        salary, base_salary_reference, valid_from, valid_to, status, reason, created_by
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'active', %s, %s)
                    """,
                    (
                        emp_id, payload["period_id"], new_ccode, off_ctype, payload["position_id"],
                        payload["salary"], payload["salary"], vf, off_valid_to,
                        f"Hợp đồng chính thức sau thử việc (Điều 27 BLLĐ): {payload['reason']}", req["created_by"],
                    ),
                )
            else:
                cur.execute(
                    "UPDATE employees SET department_id=%s, position_id=%s, level_name=%s, updated_at=NOW() WHERE id=%s",
                    (payload["department_id"], payload["position_id"], payload["level_name"], emp_id),
                )
                # Sinh Phụ lục Hợp đồng (PL-xxxx) nối tiếp theo mốc valid_from để giữ nguyên lương cũ cho Time Travel
                _close_overlapping_active_contracts(cur, emp_id, vf)
                orig_code = prev_active_contract["contract_code"] if prev_active_contract else "HĐ gốc"
                inh_type = prev_active_contract["contract_type"] if prev_active_contract else "fixed_term"
                orig_vto = prev_active_contract["valid_to"] if prev_active_contract else None
                if inh_type == "indefinite":
                    inh_vto = None
                elif orig_vto and orig_vto >= vf:
                    inh_vto = orig_vto
                else:
                    inh_vto = vf + timedelta(days=364)
                inh_exc = bool(prev_active_contract["is_foreign_or_elderly_exception"]) if prev_active_contract else False
                addendum_code = _next_contract_code(cur, "PL")
                prefix_note = "Phụ lục điều chỉnh lương (TP đề xuất → GĐ duyệt → HR ban hành)" if rtype == "salary_proposal" else f"Phụ lục điều chỉnh của {orig_code}"
                cur.execute(
                    """
                    INSERT INTO contracts (
                        employee_id, period_id, contract_code, contract_type, position_id,
                        salary, base_salary_reference, valid_from, valid_to,
                        is_foreign_or_elderly_exception, status, reason, created_by
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'active', %s, %s)
                    """,
                    (
                        emp_id, payload["period_id"], addendum_code, inh_type, payload["position_id"],
                        payload["salary"], payload["salary"], vf, inh_vto, inh_exc,
                        f"{prefix_note}: {payload['reason']}", user["sub"],
                    ),
                )

        elif rtype == "offboarding":
            leave_d = date.fromisoformat(payload["leave_date"])
            cur.execute(
                """
                UPDATE employment_periods
                SET leave_date = %s, leave_type = %s, leave_reason = %s, status = 'closed'
                WHERE id = %s
                """,
                (leave_d, payload["leave_type"], payload["leave_reason"], payload["period_id"]),
            )
            cur.execute(
                """
                UPDATE contracts
                SET status = 'terminated',
                    valid_to = CASE WHEN valid_from <= %s::date THEN LEAST(COALESCE(valid_to, %s::date), %s::date) ELSE valid_to END
                WHERE employee_id = %s AND status = 'active' AND superseded_at IS NULL
                """,
                (leave_d, leave_d, leave_d, emp_id),
            )
            cur.execute("UPDATE employees SET current_status = 'resigned', updated_at = NOW() WHERE id = %s", (emp_id,))
            cur.execute("UPDATE users SET is_active = FALSE, token_version = COALESCE(token_version, 1) + 1 WHERE employee_id = %s", (emp_id,))
            nda_end = leave_d + timedelta(days=30 * int(payload.get("nda_months", 12)))
            cur.execute(
                "INSERT INTO nda_tracking (employee_id, period_id, start_date, end_date, status) VALUES (%s, %s, %s, %s, 'active')",
                (emp_id, payload["period_id"], leave_d, nda_end),
            )

        elif rtype == "rehire":
            hire_d = date.fromisoformat(payload["hire_date"])
            cur.execute("SELECT COALESCE(MAX(period_number), 0) + 1 AS next_p FROM employment_periods WHERE employee_id = %s", (emp_id,))
            next_p = int(cur.fetchone()["next_p"])
            cur.execute(
                "INSERT INTO employment_periods (employee_id, period_number, hire_date, status) VALUES (%s, %s, %s, 'active') RETURNING id",
                (emp_id, next_p, hire_d),
            )
            new_period = cur.fetchone()
            cur.execute(
                """
                INSERT INTO career_movements (
                    employee_id, period_id, movement_type, department_id, position_id,
                    level_name, salary, valid_from, reason, created_by
                )
                VALUES (%s,%s,'onboard',%s,%s,%s,%s,%s,%s,%s)
                """,
                (emp_id, new_period["id"], payload["department_id"], payload["position_id"], payload["level_name"], payload["salary"], hire_d, payload["reason"], req["created_by"]),
            )
            _close_overlapping_active_contracts(cur, emp_id, hire_d)
            rehire_ccode = _next_contract_code(cur, "HD-TV")
            cur.execute(
                """
                INSERT INTO contracts (
                    employee_id, period_id, contract_code, contract_type, position_id,
                    salary, base_salary_reference, valid_from, valid_to, status, reason, created_by
                )
                VALUES (%s, %s, %s, 'probation', %s, %s, %s, %s, (%s::date + 59), 'active', %s, %s)
                """,
                (
                    emp_id, new_period["id"], rehire_ccode, payload["position_id"],
                    payload["salary"], payload["salary"], hire_d, hire_d,
                    f"Hợp đồng thử việc Đợt {next_p}: {payload['reason']}", req["created_by"],
                ),
            )
            cur.execute(
                "UPDATE employees SET department_id=%s, position_id=%s, level_name=%s, current_status='probation', updated_at=NOW() WHERE id=%s",
                (payload["department_id"], payload["position_id"], payload["level_name"], emp_id),
            )
            cur.execute("UPDATE users SET is_active = TRUE WHERE employee_id = %s", (emp_id,))

        if rtype == "salary_proposal" and user["role"] == "hr_admin":
            cur.execute(
                """
                UPDATE approval_requests
                SET status = 'approved',
                    workflow_stage = 'completed',
                    hr_confirmed_by = %s,
                    hr_confirmed_at = NOW(),
                    approved_by = %s,
                    decided_at = NOW()
                WHERE id = %s
                """,
                (user["sub"], user["sub"], request_id),
            )
        elif rtype in ("contract_new", "contract_renew") and user["role"] == "director":
            cur.execute(
                """
                UPDATE approval_requests
                SET status = 'approved',
                    workflow_stage = 'completed',
                    director_approved_by = %s,
                    director_approved_at = NOW(),
                    approved_by = %s,
                    decided_at = NOW()
                WHERE id = %s
                """,
                (user["sub"], user["sub"], request_id),
            )
        else:
            cur.execute(
                "UPDATE approval_requests SET status='approved', workflow_stage='completed', approved_by=%s, decided_at=NOW() WHERE id=%s",
                (user["sub"], request_id),
            )

        cur.execute(
            "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
            (
                req["created_by"],
                f"Đã phê duyệt: {rtype_label}",
                f"Đề xuất {rtype_label.lower()} cho {emp_label} đã được {user['full_name']} phê duyệt và cập nhật đồng bộ hồ sơ.",
            ),
        )
        cur.execute("SELECT id FROM users WHERE employee_id = %s", (emp_id,))
        emp_user = cur.fetchone()
        if emp_user:
            if rtype in ("contract_new", "contract_renew"):
                emp_noti_title = f"Bạn đã nhận lại Hợp đồng chính thức ({payload.get('contract_code', '')})"
                emp_noti_msg = f"Ban Giám đốc ({user['full_name']}) đã phê duyệt hợp đồng {payload.get('contract_code', '')}. Vui lòng mở Hồ sơ 360° để xem bản chuẩn A4 và ký điện tử (hoặc từ chối ký có lý do)."
            elif rtype == "salary_proposal":
                emp_noti_title = "Phụ lục điều chỉnh lương mới đã ban hành"
                emp_noti_msg = "Đề xuất điều chỉnh lương của bạn đã qua đủ 3 cấp (Trưởng phòng → Giám đốc → HR). Vui lòng mở Hồ sơ 360° để xem và ký điện tử Phụ lục mới."
            else:
                emp_noti_title = f"Thông báo nhân sự: {rtype_label}"
                emp_noti_msg = "Hồ sơ công tác / hợp đồng của bạn vừa được cập nhật theo quyết định phê duyệt mới nhất."
            cur.execute(
                "INSERT INTO notifications (user_id, title, message) VALUES (%s, %s, %s)",
                (emp_user["id"], emp_noti_title, emp_noti_msg),
            )

        audit_action = "HR_CONFIRM_SALARY_PROPOSAL" if (rtype == "salary_proposal" and user["role"] == "hr_admin") else f"APPROVE_{rtype.upper()}"
        write_audit_log(cur, user["sub"], user["role"], audit_action, "approval_request", request_id, {"employee_code": req["employee_code"]})
        conn.commit()
        return {"status": "approved"}


@router.get("/audit-logs")
def get_audit_logs(user: dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100")
        rows = cur.fetchall()
        if user["role"] == "employee":
            rows = [
                r for r in rows
                if str(r.get("actor_user_id")) == user["sub"]
                or str(r.get("entity_id")) == str(user.get("employee_id"))
            ]
        elif user["role"] == "dept_manager":
            cur.execute("SELECT id::text AS eid FROM employees WHERE department_id = %s", (user.get("department_id"),))
            dept_emp_ids = {r["eid"] for r in cur.fetchall()}
            rows = [
                r for r in rows
                if str(r.get("actor_user_id")) == user["sub"]
                or str(r.get("entity_id")) in dept_emp_ids
            ]
        return rows


@router.get("/meta")
def get_metadata():
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT id, code, name FROM departments ORDER BY code")
        depts = cur.fetchall()
        cur.execute(
            "SELECT id, code, title, department_id, required_education_level, is_management_role FROM positions ORDER BY department_id, code"
        )
        positions = cur.fetchall()
        cur.execute("SELECT key, value, description FROM system_configs")
        configs = cur.fetchall()
        return {"departments": depts, "positions": positions, "configs": configs}


@router.get("/rulebook")
def get_legal_rulebook():
    return load_rulebook()


@router.get("/notifications")
def list_notifications(user: dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT * FROM notifications WHERE user_id = %s OR user_id IS NULL ORDER BY created_at DESC LIMIT 30",
            (user["sub"],),
        )
        return cur.fetchall()


@router.post("/notifications/read-all")
def mark_all_notifications_read(user: dict[str, Any] = Depends(get_current_user)):
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("UPDATE notifications SET is_read = TRUE WHERE user_id = %s", (user["sub"],))
        conn.commit()
        return {"status": "ok"}


@router.get("/labor-book")
def get_labor_management_book(user: dict[str, Any] = Depends(get_current_user)):
    """
    Sổ quản lý lao động điện tử (Điều 3 NĐ 145/2020/NĐ-CP)
    & Tổng hợp báo cáo tình hình thay đổi lao động (Điều 4 NĐ 145/2020/NĐ-CP - Mẫu 01/PLI).
    """
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT e.id, e.employee_code, e.full_name, e.gender, e.dob, e.permanent_address,
                   e.current_status, e.level_name, d.name AS department_name,
                   p.title AS position_title, p.required_education_level,
                   ep.hire_date, ep.leave_date, ep.leave_reason,
                   c.contract_code, c.contract_type, c.valid_from AS contract_start, c.valid_to AS contract_end
            FROM employees e
            LEFT JOIN departments d ON d.id = e.department_id
            LEFT JOIN positions p ON p.id = e.position_id
            LEFT JOIN LATERAL (
                SELECT * FROM employment_periods ep2
                WHERE ep2.employee_id = e.id ORDER BY ep2.period_number DESC LIMIT 1
            ) ep ON TRUE
            LEFT JOIN LATERAL (
                SELECT * FROM contracts c2
                WHERE c2.employee_id = e.id AND c2.superseded_at IS NULL
                ORDER BY c2.valid_from DESC LIMIT 1
            ) c ON TRUE
            WHERE (
                %s IN ('director', 'hr_admin')
                OR (%s = 'dept_manager' AND e.department_id = %s::uuid)
                OR (%s = 'employee' AND e.id = %s::uuid)
            )
            ORDER BY e.employee_code
            """,
            (user["role"], user["role"], user.get("department_id"), user["role"], user.get("employee_id")),
        )
        records = cur.fetchall()

        # Mask CCCD/Lương qua fn_get_employees_by_role để ghép vào Sổ quản lý lao động
        cur.execute(
            "SELECT id, national_id_display, current_salary_display FROM fn_get_employees_by_role(%s, %s, %s)",
            (user["role"], user.get("department_id"), user.get("employee_id")),
        )
        masked_map = {str(r["id"]): r for r in cur.fetchall()}

    for rec in records:
        m = masked_map.get(str(rec["id"]), {})
        rec["national_id_display"] = m.get("national_id_display", "****")
        rec["current_salary_display"] = m.get("current_salary_display", "***.*** VNĐ")

    summary_01_pli = {
        "total_employees": len(records),
        "active_official": sum(1 for r in records if r["current_status"] == "active"),
        "probation": sum(1 for r in records if r["current_status"] == "probation"),
        "resigned": sum(1 for r in records if r["current_status"] == "resigned"),
        "female_count": sum(1 for r in records if r.get("gender") == "Nữ"),
        "indefinite_contracts": sum(1 for r in records if r.get("contract_type") == "indefinite"),
        "fixed_term_contracts": sum(1 for r in records if r.get("contract_type") == "fixed_term"),
        "probation_contracts": sum(1 for r in records if r.get("contract_type") == "probation"),
    }
    return {"summary_01_pli": summary_01_pli, "records": records}


class SystemConfigUpdateRequest(BaseModel):
    salary_increase_threshold_pct: float
    default_alert_horizon_days: int = 30


@router.get("/system/integrations-status")
def get_integrations_status(user: dict[str, Any] = Depends(require_roles("hr_admin", "director"))):
    return {
        "production_mode": not settings.demo_mode,
        "gemini_model": settings.gemini_model,
        "gemini_fallback_model": settings.gemini_fallback_model,
        "gemini_configured": bool(settings.gemini_api_key),
        "smtp_configured": bool(settings.smtp_user and settings.smtp_password),
        "smtp_host": settings.smtp_host if settings.smtp_user else None,
        "smtp_user": settings.smtp_user or None,
        "resend_configured": bool(settings.resend_api_key),
        "frontend_url": settings.frontend_url,
    }


@router.patch("/system/configs")
def update_system_configs(
    body: SystemConfigUpdateRequest,
    user: dict[str, Any] = Depends(require_roles("director")),
):
    if not (0.0 <= body.salary_increase_threshold_pct <= 100.0):
        raise HTTPException(status_code=400, detail="Ngưỡng % tăng lương phải nằm trong khoảng 0% đến 100%.")
    horizon = max(7, min(body.default_alert_horizon_days, 180))
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO system_configs (key, value, description)
            VALUES (%s, %s, %s)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
            """,
            (
                "salary_increase_threshold_pct",
                str(round(body.salary_increase_threshold_pct, 2)),
                "Ngưỡng phần trăm tăng lương bắt buộc Ban Giám đốc phê duyệt",
            ),
        )
        cur.execute(
            """
            INSERT INTO system_configs (key, value, description)
            VALUES (%s, %s, %s)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
            """,
            (
                "default_alert_horizon_days",
                str(horizon),
                "Số ngày cảnh báo trước khi hợp đồng hết hạn",
            ),
        )
        write_audit_log(
            cur, user["sub"], user["role"], "UPDATE_SYSTEM_CONFIG", "system", "configs",
            {"note": f"Cập nhật ngưỡng tăng lương {body.salary_increase_threshold_pct}%, cảnh báo {horizon} ngày"},
        )
        conn.commit()
        return {"status": "ok", "salary_increase_threshold_pct": body.salary_increase_threshold_pct, "default_alert_horizon_days": horizon}
