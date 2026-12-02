from contextlib import contextmanager
import logging
from pathlib import Path
from typing import Any, Iterator
import psycopg
from psycopg.rows import dict_row
from app.config import settings

logger = logging.getLogger(__name__)


def ensure_v7_schema() -> None:
    """Idempotently apply v7 workflow & immutable legal history migration on startup."""
    sql_path = Path(__file__).resolve().parents[2] / "database" / "migration_v7_workflows_and_legal_history.sql"
    if not sql_path.exists():
        return
    try:
        sql = sql_path.read_text(encoding="utf-8")
        with get_conn() as conn:
            conn.execute(sql)
            conn.commit()
    except Exception as exc:
        logger.warning("Auto-applying migration v7 skipped/failed: %s", exc)


@contextmanager
def get_conn() -> Iterator[psycopg.Connection[Any]]:
    conn = psycopg.connect(
        settings.database_url,
        row_factory=dict_row,
        connect_timeout=max(1, settings.database_connect_timeout_seconds),
    )
    try:
        yield conn
    finally:
        conn.close()


def write_audit_log(
    cur: psycopg.Cursor[Any],
    actor_user_id: str | None,
    actor_role: str | None,
    action: str,
    entity_type: str,
    entity_id: str | None,
    details: dict[str, Any] | None = None,
) -> None:
    import json

    cur.execute(
        """
        INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, details_json)
        VALUES (%s, %s, %s, %s, %s, %s::jsonb)
        """,
        (actor_user_id, actor_role, action, entity_type, entity_id, json.dumps(details or {}, ensure_ascii=False, default=str)),
    )
