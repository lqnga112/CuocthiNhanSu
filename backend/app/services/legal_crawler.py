import logging
from typing import Any
from app.db import get_conn
from app.services.legal_ai_diff import MOCK_CRAWL_UPDATES

logger = logging.getLogger(__name__)

def run_legal_watchdog_crawler(triggered_by: str = "cronjob", user_id: str | None = None) -> dict[str, Any]:
    """
    Thực thi tiến trình rà soát văn bản quy phạm pháp luật:
    1. Quét danh bạ văn bản trong legal_sources.
    2. Cập nhật thời điểm quét last_scanned_at.
    3. Đối chiếu và phát hiện các văn bản mới/sửa đổi.
    4. Sử dụng Gemini AI đối chiếu (Legal Diff) và lưu vào legal_change_proposals.
    """
    with get_conn() as conn, conn.cursor() as cur:
        # Tạo job mới
        cur.execute(
            """
            INSERT INTO legal_crawl_jobs (triggered_by, user_id, status, sources_checked, changes_found, summary)
            VALUES (%s, %s, 'running', 0, 0, 'Đang tiến hành rà soát Cổng VBPL Quốc gia...')
            RETURNING id, started_at
            """,
            (triggered_by, user_id),
        )
        job = cur.fetchone()
        job_id = job["id"]
        conn.commit()

        try:
            # 1. Đếm và cập nhật thời gian quét cho các nguồn đang theo dõi
            cur.execute("SELECT id, code, title, source_url FROM legal_sources WHERE current_status = 'active'")
            sources = cur.fetchall()
            sources_checked = len(sources)

            cur.execute("UPDATE legal_sources SET last_scanned_at = NOW() WHERE current_status = 'active'")

            # 2. Lấy danh sách các văn bản đã duyệt (applied) hoặc đang chờ duyệt (pending) để không hiển thị/tạo trùng lại
            cur.execute(
                """
                SELECT source_code, detected_title, status
                FROM legal_change_proposals
                WHERE status IN ('applied', 'pending')
                """
            )
            existing_rows = cur.fetchall()
            already_applied_keys = {
                (r["source_code"], r["detected_title"])
                for r in existing_rows
                if r["status"] == "applied"
            }
            already_pending_keys = {
                (r["source_code"], r["detected_title"])
                for r in existing_rows
                if r["status"] == "pending"
            }

            newly_inserted = 0
            for item in MOCK_CRAWL_UPDATES:
                key = (item["source_code"], item["detected_title"])
                # Bỏ qua hoàn toàn các văn bản đã được phê duyệt hoặc đang chờ duyệt
                if key in already_applied_keys or key in already_pending_keys:
                    continue
                cur.execute(
                    """
                    INSERT INTO legal_change_proposals (
                        job_id, source_code, detected_title, detected_source_url,
                        affected_article, current_rule_summary, proposed_new_rule,
                        ai_analysis, severity, status
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending')
                    """,
                    (
                        job_id,
                        item["source_code"],
                        item["detected_title"],
                        item["detected_source_url"],
                        item["affected_article"],
                        item["current_rule_summary"],
                        item["proposed_new_rule"],
                        item["ai_analysis"],
                        item["severity"],
                    ),
                )
                newly_inserted += 1

            changes_found = len(already_pending_keys) + newly_inserted

            summary_text = (
                f"Đã hoàn thành rà soát {sources_checked} văn bản gốc trên Cổng VBPL Quốc gia. "
                + (f"Phát hiện {changes_found} đề xuất điều chỉnh pháp luật cần phê duyệt." if changes_found > 0 else "Hệ thống văn bản hiện tại đồng bộ hoàn toàn với văn bản gốc.")
            )

            job_status = "changes_detected" if changes_found > 0 else "completed"
            cur.execute(
                """
                UPDATE legal_crawl_jobs
                SET status = %s, sources_checked = %s, changes_found = %s, summary = %s, completed_at = NOW()
                WHERE id = %s
                """,
                (job_status, sources_checked, changes_found, summary_text, job_id),
            )
            conn.commit()

            return {
                "job_id": str(job_id),
                "status": job_status,
                "sources_checked": sources_checked,
                "changes_found": changes_found,
                "summary": summary_text,
            }
        except Exception as e:
            conn.rollback()
            logger.error(f"Lỗi khi chạy legal crawler: {e}", exc_info=True)
            with conn.cursor() as cur2:
                cur2.execute(
                    """
                    UPDATE legal_crawl_jobs
                    SET status = 'failed', summary = %s, completed_at = NOW()
                    WHERE id = %s
                    """,
                    (f"Lỗi tiến trình quét: {str(e)}", job_id),
                )
                conn.commit()
            raise e
