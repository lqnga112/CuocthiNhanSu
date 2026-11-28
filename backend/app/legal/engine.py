import json
from datetime import date
from pathlib import Path
from typing import Any

RULEBOOK_PATH = Path(__file__).parent / "rulebook.json"


def load_rulebook() -> dict[str, Any]:
    with RULEBOOK_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def get_citation_by_id(rule_id: str) -> dict[str, Any]:
    rb = load_rulebook()
    for c in rb.get("citations", []):
        if c["rule_id"] == rule_id:
            return c
    return {}


def audit_contract_rules(
    contract_type: str,
    required_education_level: str,
    valid_from: date,
    valid_to: date | None,
    salary: float,
    base_salary_reference: float | None = None,
    prior_probation_same_job: int = 0,
    prior_fixed_term_count: int = 0,
    is_foreign_or_elderly_exception: bool = False,
    underlying_contract_days: int | None = None,
) -> dict[str, Any]:
    """
    Hàm Python thuần (Deterministic) kiểm tra Điều 20, 24, 25, 26 BLLĐ 2019
    dựa trên Rulebook JSON, đính kèm đầy đủ trích dẫn văn bản gốc (citation).
    """
    rb = load_rulebook()
    articles = rb["articles"]
    violations: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    applied_citations: list[dict[str, Any]] = []

    def add_citation(rid: str):
        cit = get_citation_by_id(rid)
        if cit and all(x["rule_id"] != rid for x in applied_citations):
            applied_citations.append(cit)
        return cit

    if valid_to is not None and valid_to < valid_from:
        violations.append({
            "rule_id": "TIME_SANITY",
            "article": "Logic thời gian",
            "severity": "HIGH",
            "message": "Ngày kết thúc hợp đồng không được nhỏ hơn ngày bắt đầu.",
        })

    # 1. Kiểm tra Điều 24 & Điều 25 (Thử việc)
    if contract_type == "probation":
        cit_d25 = add_citation("BLLD2019_D25")
        cit_d24 = add_citation("BLLD2019_D24")

        if underlying_contract_days is not None and underlying_contract_days < 30:
            violations.append({
                "rule_id": "BLLD2019_D24",
                "article": "Điều 24 Khoản 3 BLLĐ 2019",
                "severity": "HIGH",
                "message": "Không áp dụng thử việc đối với người lao động giao kết hợp đồng lao động có thời hạn dưới 01 tháng (< 30 ngày).",
                "citation": cit_d24,
            })

        if prior_probation_same_job >= 1:
            violations.append({
                "rule_id": "BLLD2019_D25",
                "article": "Điều 25 BLLĐ 2019",
                "severity": "HIGH",
                "message": "Chỉ được thử việc 01 lần đối với một công việc. Nhân sự đã từng thử việc vị trí này.",
                "citation": cit_d25,
            })

        tiers = articles["dieu_25_probation"]["max_days_by_education_level"]
        tier_info = tiers.get(required_education_level)
        if not tier_info:
            violations.append({
                "rule_id": "BLLD2019_D25",
                "article": "Điều 25 BLLĐ 2019",
                "severity": "HIGH",
                "message": f"Thiếu hoặc sai giá trị 'trình độ yêu cầu' ({required_education_level}).",
                "citation": cit_d25,
            })
        elif valid_to is None:
            violations.append({
                "rule_id": "BLLD2019_D25",
                "article": "Điều 25 BLLĐ 2019",
                "severity": "HIGH",
                "message": "Hợp đồng thử việc bắt buộc phải có ngày kết thúc.",
                "citation": cit_d25,
            })
        else:
            duration_days = (valid_to - valid_from).days + 1
            max_days = tier_info["max_days"]
            if duration_days > max_days:
                violations.append({
                    "rule_id": "BLLD2019_D25",
                    "article": "Điều 25 BLLĐ 2019",
                    "severity": "HIGH",
                    "message": (
                        f"Thời gian thử việc {duration_days} ngày vượt mức tối đa {max_days} ngày "
                        f"đối với nhóm '{tier_info['label']}'."
                    ),
                    "citation": cit_d25,
                })

        # 2. Kiểm tra Điều 26 (Lương thử việc >= 85%)
        cit_d26 = add_citation("BLLD2019_D26")
        if base_salary_reference and base_salary_reference > 0:
            min_ratio = articles["dieu_26_probation_salary"]["min_ratio"]
            actual_ratio = salary / base_salary_reference
            if actual_ratio < min_ratio:
                violations.append({
                    "rule_id": "BLLD2019_D26",
                    "article": "Điều 26 BLLĐ 2019",
                    "severity": "HIGH",
                    "message": (
                        f"Lương thử việc ({salary:,.0f} VNĐ) chỉ đạt {actual_ratio*100:.1f}% mức lương chính thức "
                        f"({base_salary_reference:,.0f} VNĐ), thấp hơn mức tối thiểu 85%."
                    ),
                    "citation": cit_d26,
                })

    # 3. Kiểm tra Điều 20 (Giới hạn 36 tháng & tối đa 2 lần HĐ xác định thời hạn)
    if contract_type == "fixed_term":
        cit_d20 = add_citation("BLLD2019_D20")
        max_fixed_days = articles["dieu_20_contract_types"].get("max_fixed_term_days", 1096)
        if valid_to is None:
            violations.append({
                "rule_id": "BLLD2019_D20",
                "article": "Điều 20 BLLĐ 2019",
                "severity": "HIGH",
                "message": "Hợp đồng xác định thời hạn bắt buộc có ngày hết hạn.",
                "citation": cit_d20,
            })
        else:
            duration_days = (valid_to - valid_from).days + 1
            if duration_days > max_fixed_days:
                violations.append({
                    "rule_id": "BLLD2019_D20",
                    "article": "Điều 20 Khoản 1b BLLĐ 2019",
                    "severity": "HIGH",
                    "message": (
                        f"Thời hạn hợp đồng xác định thời hạn là {duration_days} ngày, vượt quá giới hạn tối đa "
                        f"36 tháng ({max_fixed_days} ngày) theo Điều 20 BLLĐ 2019."
                    ),
                    "citation": cit_d20,
                })

        max_fixed = articles["dieu_20_contract_types"]["max_consecutive_fixed_term"]
        if prior_fixed_term_count >= max_fixed:
            if is_foreign_or_elderly_exception:
                warnings.append({
                    "rule_id": "BLLD2019_D20",
                    "article": "Điều 20 Khoản 2c BLLĐ 2019",
                    "severity": "INFO",
                    "message": (
                        f"Nhân sự đã ký {prior_fixed_term_count} lần HĐ xác định thời hạn, nhưng được áp dụng "
                        "cờ ngoại lệ (lao động cao tuổi / nước ngoài / ngoại lệ luật định)."
                    ),
                    "citation": cit_d20,
                })
            else:
                violations.append({
                    "rule_id": "BLLD2019_D20",
                    "article": "Điều 20 Khoản 2c BLLĐ 2019",
                    "severity": "HIGH",
                    "message": (
                        f"Nhân sự đã ký {prior_fixed_term_count} lần HĐ xác định thời hạn. "
                        "Lần tiếp theo bắt buộc chuyển sang HĐ không xác định thời hạn (trừ trường hợp ngoại lệ)."
                    ),
                    "citation": cit_d20,
                })

    if contract_type == "indefinite":
        add_citation("BLLD2019_D20")

    return {
        "is_compliant": len(violations) == 0,
        "violations": violations,
        "warnings": warnings,
        "applied_citations": applied_citations,
        "review_note": rb["review_note"],
    }


def check_resignation_notice_rule(
    contract_type: str,
    contract_valid_from: date | None,
    contract_valid_to: date | None,
    request_date: date,
    proposed_leave_date: date,
) -> dict[str, Any]:
    """
    Kiểm tra thời hạn báo trước khi nghỉ việc theo Điều 35 & Điều 27 Khoản 2 BLLĐ 2019.
    """
    notice_days = (proposed_leave_date - request_date).days
    if contract_type == "probation":
        req_days = 0
        cit = get_citation_by_id("BLLD2019_D27")
        rule_label = "Điều 27 Khoản 2 BLLĐ 2019 (Trong thời gian thử việc không cần báo trước)"
    elif contract_type == "indefinite":
        req_days = 45
        cit = get_citation_by_id("BLLD2019_D35")
        rule_label = "Điều 35 Khoản 1a BLLĐ 2019 (HĐ không xác định thời hạn: báo trước ít nhất 45 ngày)"
    else:
        total_days = ((contract_valid_to - contract_valid_from).days + 1) if (contract_valid_from and contract_valid_to) else 365
        if total_days < 360:
            req_days = 3
            rule_label = "Điều 35 Khoản 1c BLLĐ 2019 (HĐ xác định thời hạn dưới 12 tháng: báo trước ít nhất 03 ngày làm việc)"
        else:
            req_days = 30
            rule_label = "Điều 35 Khoản 1b BLLĐ 2019 (HĐ xác định thời hạn từ 12–36 tháng: báo trước ít nhất 30 ngày)"
        cit = get_citation_by_id("BLLD2019_D35")

    is_compliant = notice_days >= req_days
    return {
        "is_compliant": is_compliant,
        "actual_notice_days": notice_days,
        "required_notice_days": req_days,
        "rule_label": rule_label,
        "citation": cit,
        "message": (
            f"Đảm bảo thời hạn báo trước ({notice_days} ngày ≥ {req_days} ngày theo quy định)."
            if is_compliant
            else f"Chưa đủ thời hạn báo trước: mới báo trước {notice_days} ngày, quy định yêu cầu ít nhất {req_days} ngày."
        ),
    }


def compute_contract_diff(old_contract: dict[str, Any] | None, new_contract: dict[str, Any]) -> dict[str, Any]:
    """
    So sánh JSON hợp đồng cũ và mới bằng code thuần.
    """
    if not old_contract:
        return {
            "has_previous": False,
            "changes": [],
            "salary_increase_pct": 0.0,
        }

    changes: list[dict[str, Any]] = []
    fields = [
        ("contract_type", "Loại hợp đồng"),
        ("position_title", "Vị trí công tác"),
        ("salary", "Mức lương"),
        ("valid_from", "Ngày bắt đầu"),
        ("valid_to", "Ngày hết hạn"),
    ]
    for key, label in fields:
        old_val = old_contract.get(key)
        new_val = new_contract.get(key)
        if key == "salary":
            is_diff = round(float(old_val or 0)) != round(float(new_val or 0))
        else:
            is_diff = str(old_val or "") != str(new_val or "")
        if is_diff:
            changes.append({
                "field": key,
                "label": label,
                "old_value": old_val if old_val is not None else "Không xác định",
                "new_value": new_val if new_val is not None else "Không xác định",
            })

    old_sal = float(old_contract.get("salary") or 0)
    new_sal = float(new_contract.get("salary") or 0)
    increase_pct = round(((new_sal - old_sal) / old_sal) * 100, 2) if old_sal > 0 else 0.0

    return {
        "has_previous": True,
        "changes": changes,
        "salary_increase_pct": increase_pct,
    }
