from datetime import date
import json
from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.config import settings
from app.db import get_conn
from app.legal.engine import load_rulebook
from app.security import get_current_user

router = APIRouter(prefix="/api/ai", tags=["ai-copilot"])


class CopilotAskRequest(BaseModel):
    question: str


def _deterministic_hr_answer(
    q: str,
    employees: list[dict[str, Any]],
    contracts_by_emp: dict[str, list[dict[str, Any]]],
    pending_approvals: int,
    pending_onboard: int,
    rulebook: dict[str, Any],
) -> tuple[str, list[dict[str, str]]]:
    q_low = q.lower()
    refs: list[dict[str, str]] = []
    today = date.today()

    # 1. Tìm xem câu hỏi có nhắc cụ thể tên hoặc mã nhân viên nào không
    matched_emps = [
        e for e in employees
        if e["employee_code"].lower() in q_low
        or e["full_name"].lower() in q_low
        or " ".join(e["full_name"].lower().split()[-2:]) in q_low
    ]

    if matched_emps:
        emp = matched_emps[0]
        refs.append({"id": str(emp["id"]), "code": emp["employee_code"], "name": emp["full_name"]})
        emp_contracts = contracts_by_emp.get(str(emp["id"]), [])
        fixed_main = [
            c for c in emp_contracts
            if c["contract_type"] == "fixed_term" and not str(c["contract_code"]).startswith("PL-")
        ]
        active_c = next((c for c in emp_contracts if c["status"] == "active"), None)
        status_vi = {"active": "Chính thức", "probation": "Đang thử việc", "resigned": "Đã nghỉ việc"}.get(emp["current_status"], emp["current_status"])

        lines = [
            f"**Hồ sơ {emp['employee_code']} — {emp['full_name']}** ({emp['position_title']} • {emp['department_name']}):",
            f"- Trạng thái hiện tại: **{status_vi}** | Mức lương hiển thị: **{emp['current_salary_display']}**.",
        ]
        if active_c:
            ctype_vi = {"probation": "HĐ Thử việc", "fixed_term": "HĐ Xác định thời hạn", "indefinite": "HĐ Không xác định thời hạn"}.get(active_c["contract_type"], active_c["contract_type"])
            lines.append(
                f"- Văn bản đang hiệu lực: **{active_c['contract_code']}** ({ctype_vi}), từ `{active_c['valid_from']}` đến `{active_c['valid_to'] or 'Vô thời hạn'}`."
            )
        lines.append(f"- Số lần đã ký HĐ xác định thời hạn chính: **{len(fixed_main)}/2 lần** theo Điều 20 BLLĐ 2019.")
        if len(fixed_main) >= 2:
            lines.append("- **Lưu ý Pháp lý (Điều 20 Khoản 2c):** Nhân sự đã đủ 02 lần ký HĐ xác định thời hạn liên tiếp — lần gia hạn tiếp theo bắt buộc chuyển sang **Hợp đồng không xác định thời hạn** (trừ ngoại lệ luật định).")
        elif emp["current_status"] == "probation":
            lines.append("- **Gợi ý thao tác:** Bạn có thể mở Hồ sơ 360° bên dưới để thực hiện **Đánh giá kết thúc thử việc (Điều 27)** và phát hành HĐ chính thức.")
        return "\n".join(lines), refs

    # 2. Hỏi về sắp hết hạn hợp đồng / thử việc
    if any(k in q_low for k in ["hết hạn", "thử việc", "cảnh báo", "sắp đến hạn", "gia hạn"]):
        exp_list = []
        prob_list = []
        for e in employees:
            if e["current_status"] == "resigned":
                continue
            for c in contracts_by_emp.get(str(e["id"]), []):
                if c["status"] == "active" and c["valid_to"]:
                    rem = (c["valid_to"] - today).days
                    if 0 <= rem <= 30:
                        exp_list.append((rem, e, c))
                    if c["contract_type"] == "probation" and 0 <= rem <= 30:
                        prob_list.append((rem, e, c))
        exp_list.sort(key=lambda x: x[0])
        prob_list.sort(key=lambda x: x[0])

        target = prob_list if "thử việc" in q_low and prob_list else exp_list
        if not target:
            return "Hiện tại không có hợp đồng hoặc đợt thử việc nào sắp hết hạn trong 30 ngày tới.", []

        lines = [f"Hiện có **{len(target)} hồ sơ** cần lưu ý trong 30 ngày tới:"]
        for rem, e, c in target[:5]:
            refs.append({"id": str(e["id"]), "code": e["employee_code"], "name": e["full_name"]})
            lines.append(f"- **{e['employee_code']} — {e['full_name']}** ({c['contract_code']}): còn **{rem} ngày** (hết hạn `{c['valid_to']}`).")
        lines.append("\nBấm vào tên nhân sự bên dưới để mở thẳng Hồ sơ 360° và xử lý đánh giá / gia hạn.")
        return "\n".join(lines), refs

    # 3. Hỏi về điều luật (Điều 20, 24, 25, 26, 27, 35, báo trước, thử việc tối đa...)
    if any(k in q_low for k in ["điều 20", "điều 24", "điều 25", "điều 26", "điều 27", "điều 35", "báo trước", "luật", "85%", "36 tháng"]):
        cits = rulebook.get("citations", [])
        matched_cits = [
            c for c in cits
            if any(tok in c["article"].lower() or tok in c["summary_quote"].lower() for tok in ["20", "24", "25", "26", "27", "35"] if tok in q_low)
        ] or cits[:3]
        lines = ["**Căn cứ theo Bộ luật Lao động số 45/2019/QH14 đang áp dụng trên hệ thống:**"]
        for c in matched_cits[:3]:
            lines.append(f"- **{c['article']} ({c['document_number']}):** {c['summary_quote']}")
        lines.append(f"\n*{rulebook.get('review_note', '')}*")
        return "\n".join(lines), []

    # 4. Tổng quan tình hình công ty / việc cần xử lý
    active_cnt = sum(1 for e in employees if e["current_status"] == "active")
    prob_cnt = sum(1 for e in employees if e["current_status"] == "probation")
    res_cnt = sum(1 for e in employees if e["current_status"] == "resigned")
    return (
        f"**Tổng hợp nhanh dữ liệu nhân sự hiện tại (trong phạm vi quyền của bạn):**\n"
        f"- Tổng hồ sơ quản lý: **{len(employees)} nhân sự** ({active_cnt} chính thức, {prob_cnt} đang thử việc, {res_cnt} đã nghỉ việc).\n"
        f"- Đề xuất đang chờ phê duyệt: **{pending_approvals} yêu cầu** | Ứng viên chờ tiếp nhận: **{pending_onboard} hồ sơ**.\n"
        f"- Bạn có thể hỏi cụ thể tên nhân viên (VD: *\"Kiểm tra hợp đồng của Nguyễn Minh Anh\"*), hỏi *\"Ai sắp hết hạn hợp đồng?\"*, hoặc hỏi quy định *\"Điều 20, Điều 25, Điều 35\"*."
    ), []


@router.post("/copilot")
def ask_hr_legal_copilot(body: CopilotAskRequest, user: dict[str, Any] = Depends(get_current_user)):
    q = body.question.strip()
    if not q:
        raise HTTPException(status_code=400, detail="Vui lòng nhập nội dung câu hỏi.")

    rb = load_rulebook()
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            "SELECT * FROM fn_get_employees_by_role(%s, %s, %s)",
            (user["role"], user.get("department_id"), user.get("employee_id")),
        )
        employees = cur.fetchall()
        emp_ids = [str(e["id"]) for e in employees]

        contracts_by_emp: dict[str, list[dict[str, Any]]] = {}
        if emp_ids:
            cur.execute(
                """
                SELECT employee_id, contract_code, contract_type, valid_from, valid_to, status
                FROM contracts
                WHERE superseded_at IS NULL AND employee_id::text = ANY(%s)
                ORDER BY valid_from DESC
                """,
                (emp_ids,),
            )
            for c in cur.fetchall():
                contracts_by_emp.setdefault(str(c["employee_id"]), []).append(c)

        cur.execute("SELECT COUNT(*) AS cnt FROM approval_requests WHERE status = 'pending' AND target_employee_id::text = ANY(%s)", (emp_ids,))
        pending_approvals = int(cur.fetchone()["cnt"])
        if user["role"] in ("hr_admin", "director"):
            cur.execute("SELECT COUNT(*) AS cnt FROM onboarding_submissions WHERE status = 'pending'")
            pending_onboard = int(cur.fetchone()["cnt"])
        elif user["role"] == "dept_manager":
            cur.execute(
                """SELECT COUNT(*) AS cnt FROM onboarding_submissions s
                   JOIN onboarding_tokens t ON t.id = s.token_id
                   WHERE s.status = 'pending' AND t.target_department_id = %s""",
                (user.get("department_id"),),
            )
            pending_onboard = int(cur.fetchone()["cnt"])
        else:
            pending_onboard = 0

    det_answer, refs = _deterministic_hr_answer(q, employees, contracts_by_emp, pending_approvals, pending_onboard, rb)

    if not settings.gemini_api_key:
        return {
            "answer": det_answer,
            "referenced_employees": refs,
            "ai_engine": "Rulebook & Live DB Engine (Chưa điền GEMINI_API_KEY)",
        }

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.gemini_api_key)
        compact_emps = [
            {
                "code": e["employee_code"],
                "name": e["full_name"],
                "dept": e["department_name"],
                "pos": e["position_title"],
                "status": e["current_status"],
                "salary": e["current_salary_display"],
                "contracts": [
                    {
                        "code": c["contract_code"],
                        "type": c["contract_type"],
                        "from": str(c["valid_from"]),
                        "to": str(c["valid_to"]) if c["valid_to"] else None,
                        "status": c["status"],
                    }
                    for c in contracts_by_emp.get(str(e["id"]), [])[:3]
                ],
            }
            for e in employees
        ]
        prompt = (
            "Bạn là Trợ lý Quản trị Nhân sự & Pháp lý Lao động thông minh của GTS Việt Nam (TalentFlow AI). "
            "Chỉ trả lời ngắn gọn, súc tích bằng tiếng Việt (tối đa 5-6 dòng, có gạch đầu dòng rõ ràng) DỰA TRÊN dữ liệu thực tế và trích dẫn luật được cung cấp dưới đây. "
            "Tuyệt đối không tự bịa số liệu hay điều luật ngoài danh sách.\n"
            f"Ngày hôm nay: {date.today().isoformat()}\n"
            f"Dữ liệu nhân sự (đã phân quyền RBAC): {json.dumps(compact_emps, ensure_ascii=False)}\n"
            f"Trích dẫn pháp lý: {json.dumps(rb.get('citations', []), ensure_ascii=False)}\n"
            f"Câu hỏi người dùng: {q}"
        )

        models_to_try = list(dict.fromkeys([settings.gemini_model, settings.gemini_fallback_model, "gemini-3.5-flash-lite"]))
        for m_name in models_to_try:
            try:
                resp = client.models.generate_content(
                    model=m_name,
                    contents=prompt,
                    config=types.GenerateContentConfig(temperature=0.1),
                )
                return {
                    "answer": resp.text.strip(),
                    "referenced_employees": refs,
                    "ai_engine": m_name,
                }
            except Exception:
                continue
    except Exception:
        pass

    return {
        "answer": det_answer,
        "referenced_employees": refs,
        "ai_engine": "Deterministic Fallback",
    }
