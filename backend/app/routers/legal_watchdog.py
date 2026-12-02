import copy
from datetime import datetime, timezone
import json
from typing import Any
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from app.db import get_conn, write_audit_log
from app.legal.engine import load_rulebook
from app.routers.auth import get_current_user
from app.services.legal_crawler import run_legal_watchdog_crawler

router = APIRouter(prefix="/api/legal/watchdog", tags=["legal_watchdog"])


class ApplyProposalRequest(BaseModel):
    proposal_id: str
    action: str = "apply"  # apply hoặc dismiss


@router.get("/status")
def get_watchdog_status(user: dict[str, Any] = Depends(get_current_user)):
    """
    Trả về toàn bộ trạng thái của Legal Watchdog:
    1. Danh bạ các văn bản đang theo dõi (legal_sources).
    2. Lịch sử các lần quét gần nhất (legal_crawl_jobs).
    3. Toàn bộ đề xuất điều chỉnh luật (pending, applied, dismissed).
    4. Lịch sử phiên bản Bộ luật bất biến (legal_rulebook_revisions) — lưu giữ toàn bộ vết cũ, không bao giờ xóa.
    """
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM legal_sources ORDER BY issued_date DESC")
        sources = cur.fetchall()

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

        cur.execute(
            """
            SELECT p.*, u.email AS applied_by_email, u.full_name AS applied_by_name
            FROM legal_change_proposals p
            LEFT JOIN users u ON u.id = p.applied_by
            ORDER BY p.created_at DESC
            """
        )
        proposals = cur.fetchall()

        cur.execute(
            """
            SELECT r.id, r.version_number, r.version_label, r.proposal_id,
                   r.source_code, r.detected_title, r.affected_article,
                   r.previous_rule_text, r.new_rule_text, r.ai_analysis,
                   r.action, r.approved_by, r.approved_by_name, r.approved_at,
                   u.email AS approved_by_email
            FROM legal_rulebook_revisions r
            LEFT JOIN users u ON u.id = r.approved_by
            ORDER BY r.version_number DESC, r.approved_at DESC
            """
        )
        revisions = cur.fetchall()

        pending_count = sum(1 for p in proposals if p["status"] == "pending")
        last_job = jobs[0] if jobs else None
        current_version = revisions[0]["version_label"] if revisions else f"v{load_rulebook().get('version', '2.0')}"

        return {
            "is_active": True,
            "cron_schedule": "0 2 1 * * (Chạy định kỳ vào 02:00 sáng ngày 01 hàng tháng)",
            "current_rulebook_version": current_version,
            "total_sources_monitored": len(sources),
            "pending_proposals_count": pending_count,
            "total_revisions_preserved": len(revisions),
            "last_scanned_at": last_job["completed_at"] if last_job else None,
            "last_job_status": last_job["status"] if last_job else "never_run",
            "sources": sources,
            "recent_jobs": jobs,
            "proposals": proposals,
            "revisions": revisions,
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
    Phê duyệt áp dụng đề xuất thay đổi luật hoặc bỏ qua.
    NGUYÊN TẮC BẤT BIẾN: Không bao giờ xóa vết quy tắc cũ; mọi thay đổi đều được ghi thành 1 phiên bản mới
    trong bảng legal_rulebook_revisions (có trigger cấm UPDATE/DELETE) kèm snapshot trước & sau.
    """
    if user["role"] not in ("hr_admin", "director"):
        raise HTTPException(status_code=403, detail="Chỉ HR Admin hoặc Ban Giám đốc mới có quyền phê duyệt thay đổi quy tắc pháp lý.")
    if body.action not in ("apply", "dismiss"):
        raise HTTPException(status_code=400, detail="action phải là 'apply' hoặc 'dismiss'.")

    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM legal_change_proposals WHERE id = %s FOR UPDATE", (body.proposal_id,))
        prop = cur.fetchone()
        if not prop:
            raise HTTPException(status_code=404, detail="Không tìm thấy đề xuất thay đổi pháp luật.")
        if prop["status"] != "pending":
            raise HTTPException(status_code=400, detail="Đề xuất này đã được xử lý và lưu vết trước đó.")

        new_status = "applied" if body.action == "apply" else "dismissed"

        # Tính số phiên bản tiếp theo (append-only, không ghi đè phiên bản cũ)
        cur.execute("SELECT COALESCE(MAX(version_number), 0) AS max_ver FROM legal_rulebook_revisions")
        next_ver = int(cur.fetchone()["max_ver"]) + 1
        version_label = f"v2.{next_ver}"

        prev_snapshot = load_rulebook()
        new_snapshot = copy.deepcopy(prev_snapshot)
        if new_status == "applied":
            new_snapshot["version"] = f"2.{next_ver}"
            amendments = list(new_snapshot.get("amendments", []))
            amendments.append({
                "version_label": version_label,
                "source_code": prop["source_code"],
                "detected_title": prop["detected_title"],
                "affected_article": prop["affected_article"],
                "previous_rule_text": prop["current_rule_summary"],
                "new_rule_text": prop["proposed_new_rule"],
                "approved_by": user["full_name"],
                "approved_at": datetime.now(timezone.utc).isoformat(),
            })
            new_snapshot["amendments"] = amendments

        cur.execute(
            """
            UPDATE legal_change_proposals
            SET status = %s, applied_by = %s, applied_at = NOW()
            WHERE id = %s
            """,
            (new_status, user["sub"], body.proposal_id),
        )

        # Lưu vết bất biến vào legal_rulebook_revisions (giữ nguyên cả quy tắc cũ & mới)
        cur.execute(
            """
            INSERT INTO legal_rulebook_revisions (
                version_number, version_label, proposal_id, source_code, detected_title,
                affected_article, previous_rule_text, new_rule_text, ai_analysis,
                action, approved_by, approved_by_name, previous_snapshot_json, new_snapshot_json
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb)
            RETURNING id, approved_at
            """,
            (
                next_ver,
                version_label,
                body.proposal_id,
                prop["source_code"],
                prop["detected_title"],
                prop["affected_article"],
                prop["current_rule_summary"],
                prop["proposed_new_rule"],
                prop["ai_analysis"],
                new_status,
                user["sub"],
                user["full_name"],
                json.dumps(prev_snapshot, ensure_ascii=False, default=str),
                json.dumps(new_snapshot, ensure_ascii=False, default=str),
            ),
        )
        rev = cur.fetchone()

        write_audit_log(
            cur,
            user["sub"],
            user["role"],
            "APPLY_LEGAL_RULE_REVISION" if new_status == "applied" else "DISMISS_LEGAL_PROPOSAL",
            "legal_rulebook",
            str(rev["id"]),
            {
                "version_label": version_label,
                "source_code": prop["source_code"],
                "affected_article": prop["affected_article"],
                "note": f"Lưu vết bất biến {version_label} ({'Áp dụng' if new_status == 'applied' else 'Bỏ qua'}) — bảo toàn nguyên vẹn quy tắc cũ",
            },
        )
        conn.commit()

        action_msg = (
            f"Đã áp dụng quy tắc mới (Phiên bản {version_label}) và lưu giữ nguyên vẹn vết quy tắc cũ trong Lịch sử Bộ luật!"
            if new_status == "applied"
            else f"Đã ghi nhận bỏ qua đề xuất và lưu vết đầy đủ ({version_label}) trong Lịch sử Bộ luật."
        )
        return {
            "success": True,
            "message": action_msg,
            "proposal_id": body.proposal_id,
            "revision_id": str(rev["id"]),
            "version_label": version_label,
            "new_status": new_status,
        }
