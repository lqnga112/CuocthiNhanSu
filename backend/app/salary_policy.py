from fastapi import HTTPException
from decimal import Decimal


def current_salary(cur, employee_id: str) -> Decimal:
    """Return the latest recorded salary, including an approved salary addendum."""
    cur.execute(
        """
        SELECT salary FROM career_movements
        WHERE employee_id = %s AND superseded_at IS NULL
        ORDER BY valid_from DESC, recorded_at DESC LIMIT 1
        """,
        (employee_id,),
    )
    row = cur.fetchone()
    if not row:
        cur.execute(
            """
            SELECT salary FROM contracts WHERE employee_id = %s AND superseded_at IS NULL AND status = 'active'
            ORDER BY valid_from DESC LIMIT 1
            """,
            (employee_id,),
        )
        row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=409, detail="Chưa có mức lương đã được phê duyệt cho nhân sự này.")
    return Decimal(str(row["salary"]))


def require_recorded_salary(cur, employee_id: str, submitted_salary: float) -> None:
    if current_salary(cur, employee_id) != Decimal(str(submitted_salary)):
        raise HTTPException(
            status_code=403,
            detail="HR chỉ được dùng mức lương đã được phê duyệt. Trưởng phòng cần lập đề xuất lương mới nếu muốn thay đổi.",
        )
