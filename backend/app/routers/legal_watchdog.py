from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.db import get_conn
from app.routers.auth import get_current_user
from app.services.legal_crawler import run_legal_watchdog_crawler

router = APIRouter(prefix="/api/legal/watchdog", tags=["legal_watchdog"])

class ApplyProposalRequest(BaseModel):
    proposal_id: str
    action: str = "apply" # apply hoặc dismiss

@router.get("/status")
def get_watchdog_status(user: dict[str, Any] = Depends(get_current_user)):
    """
    Trả về toàn bộ trạng thái của Legal Watchdog:
    1. Danh bạ các văn bản đang theo dõi (legal_sources).
    2. Lịch sử các lần quét gần nhất (legal_crawl_jobs).
    3. Các đề xuất điều chỉnh luật do AI phân tích đang chờ duyệt (legal_change_proposals).
    """
    with get_conn() as conn, conn.cursor() as cur:
        # Danh bạ văn bản
        cur.execute("SELECT * FROM legal_sources ORDER BY issued_date DESC")
        sources = cur.fetchall()

        # Lịch sử 10 lần quét gần nhất
        cur.execute(
            """
            SELECT j.*, u.email AS triggered_by_email
            FROM legal_crawl_jobs j
            LEFT JOIN users u ON u.id = j.user_id
            ORDER BY j.started_at DESC
            LIMIT 10
            """
        )
        jobs = cur.fetchall()

        # Các đề xuất thay đổi luật
        cur.execute(
            """
            SELECT p.*, u.email AS applied_by_email
            FROM legal_change_proposals p
            LEFT JOIN users u ON u.id = p.applied_by
            ORDER BY p.created_at DESC
            """
        )
        proposals = cur.fetchall()

        # Thống kê tổng hợp
        pending_count = sum(1 for p in proposals if p["status"] == "pending")
        last_job = jobs[0] if jobs else None

        return {
            "is_active": True,
            "cron_schedule": "0 2 1 * * (Chạy định kỳ vào 02:00 sáng ngày 01 hàng tháng)",
            "total_sources_monitored": len(sources),
            "pending_proposals_count": pending_count,
            "last_scanned_at": last_job["completed_at"] if last_job else None,
            "last_job_status": last_job["status"] if last_job else "never_run",
            "sources": sources,
            "recent_jobs": jobs,
            "proposals": proposals,
        }

@router.post("/trigger-scan")
def trigger_manual_scan(user: dict[str, Any] = Depends(get_current_user)):
    """
    Kích hoạt quét luật ngay lập tức (phục vụ HR Admin / Giám đốc hoặc Demo BGK)
    """
    if user["role"] not in ("hr_admin", "director"):
        raise HTTPException(status_code=403, detail="Chỉ HR Admin hoặc Ban Giám đốc mới có quyền kích hoạt quét luật.")

    try:
        result = run_legal_watchdog_crawler(triggered_by=f"manual_{user['role']}", user_id=user["sub"])
        return {
            "success": True,
            "message": "Đã hoàn thành rà soát Cổng VBPL Quốc gia & Đối chiếu AI thành công!",
            "data": result,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi tiến trình quét luật: {str(e)}")

@router.post("/apply-proposal")
def apply_proposal(body: ApplyProposalRequest, user: dict[str, Any] = Depends(get_current_user)):
    """
    Phê duyệt áp dụng đề xuất thay đổi luật hoặc bỏ qua
    """
    if user["role"] not in ("hr_admin", "director"):
        raise HTTPException(status_code=403, detail="Chỉ HR Admin hoặc Ban Giám đốc mới có quyền phê duyệt thay đổi quy tắc pháp lý.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM legal_change_proposals WHERE id = %s", (body.proposal_id,))
        prop = cur.fetchone()
        if not prop:
            raise HTTPException(status_code=404, detail="Không tìm thấy đề xuất thay đổi pháp luật.")

        new_status = "applied" if body.action == "apply" else "dismissed"
        cur.execute(
            """
            UPDATE legal_change_proposals
            SET status = %s, applied_by = %s, applied_at = NOW()
            WHERE id = %s
            """,
            (new_status, user["sub"], body.proposal_id),
        )
        conn.commit()

        action_msg = "Đã áp dụng thay đổi quy tắc pháp luật vào Rulebook thành công!" if new_status == "applied" else "Đã bỏ qua đề xuất này."
        return {
            "success": True,
            "message": action_msg,
            "proposal_id": body.proposal_id,
            "new_status": new_status,
        }
