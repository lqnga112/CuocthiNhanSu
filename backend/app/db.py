from contextlib import contextmanager
from typing import Any, Iterator
import psycopg
from psycopg.rows import dict_row
from app.config import settings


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
