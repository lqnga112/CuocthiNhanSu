from datetime import date
from app.legal.engine import audit_contract_rules, check_resignation_notice_rule, compute_contract_diff


def test_dieu_25_all_four_tiers():
    res1 = audit_contract_rules("probation", "manager_statutory", date(2026, 1, 1), date(2026, 6, 29), 45_000_000, 50_000_000)
    assert res1["is_compliant"] is True
    assert len(res1["applied_citations"]) >= 1

    res2 = audit_contract_rules("probation", "college_plus", date(2026, 1, 1), date(2026, 3, 31), 15_000_000, 15_000_000)
    assert res2["is_compliant"] is False
    assert any("Điều 25" in v["article"] for v in res2["violations"])
    assert res2["violations"][0]["citation"]["document_number"] == "45/2019/QH14"

    res3_ok = audit_contract_rules("probation", "vocational", date(2026, 1, 1), date(2026, 1, 30), 8_500_000, 10_000_000)
    res3_bad = audit_contract_rules("probation", "vocational", date(2026, 1, 1), date(2026, 2, 5), 8_500_000, 10_000_000)
    assert res3_ok["is_compliant"] is True
    assert res3_bad["is_compliant"] is False

    res4_ok = audit_contract_rules("probation", "other", date(2026, 1, 1), date(2026, 1, 6), 6_000_000, 7_000_000)
    res4_bad = audit_contract_rules("probation", "other", date(2026, 1, 1), date(2026, 1, 7), 6_000_000, 7_000_000)
    assert res4_ok["is_compliant"] is True
    assert res4_bad["is_compliant"] is False


def test_dieu_24_no_probation_under_1_month():
    res = audit_contract_rules(
        "probation", "college_plus", date(2026, 1, 1), date(2026, 1, 15), 15_000_000, 15_000_000,
        underlying_contract_days=20,
    )
    assert res["is_compliant"] is False
    assert any("Điều 24" in v["article"] for v in res["violations"])


def test_dieu_25_one_probation_per_job():
    res = audit_contract_rules(
        "probation", "college_plus", date(2026, 1, 1), date(2026, 2, 15), 15_000_000, 15_000_000,
        prior_probation_same_job=1,
    )
    assert res["is_compliant"] is False
    assert any("01 lần" in v["message"] for v in res["violations"])


def test_dieu_26_probation_salary_min_85_percent():
    res_bad = audit_contract_rules("probation", "college_plus", date(2026, 1, 1), date(2026, 2, 15), 8_000_000, 10_000_000)
    assert res_bad["is_compliant"] is False
    assert any("Điều 26" in v["article"] for v in res_bad["violations"])

    res_ok = audit_contract_rules("probation", "college_plus", date(2026, 1, 1), date(2026, 2, 15), 8_500_000, 10_000_000)
    assert res_ok["is_compliant"] is True


def test_dieu_20_fixed_term_limit_36_months_and_exception():
    res_bad = audit_contract_rules(
        "fixed_term", "college_plus", date(2026, 1, 1), date(2026, 12, 31), 20_000_000,
        prior_fixed_term_count=2, is_foreign_or_elderly_exception=False,
    )
    assert res_bad["is_compliant"] is False

    # Quá 36 tháng (4 năm) -> vi phạm Điều 20 Khoản 1b
    res_over_36m = audit_contract_rules(
        "fixed_term", "college_plus", date(2026, 1, 1), date(2030, 1, 1), 20_000_000,
        prior_fixed_term_count=0,
    )
    assert res_over_36m["is_compliant"] is False
    assert any("36 tháng" in v["message"] for v in res_over_36m["violations"])

    res_exc = audit_contract_rules(
        "fixed_term", "college_plus", date(2026, 1, 1), date(2026, 12, 31), 20_000_000,
        prior_fixed_term_count=2, is_foreign_or_elderly_exception=True,
    )
    assert res_exc["is_compliant"] is True
    assert len(res_exc["warnings"]) == 1


def test_dieu_35_resignation_notice():
    # Thử việc: 0 ngày
    r_prob = check_resignation_notice_rule("probation", date(2026, 1, 1), date(2026, 2, 28), date(2026, 1, 15), date(2026, 1, 15))
    assert r_prob["is_compliant"] is True and r_prob["required_notice_days"] == 0

    # HĐ 1 năm: cần 30 ngày
    r_fixed_bad = check_resignation_notice_rule("fixed_term", date(2026, 1, 1), date(2026, 12, 31), date(2026, 6, 1), date(2026, 6, 15))
    assert r_fixed_bad["is_compliant"] is False and r_fixed_bad["required_notice_days"] == 30

    # HĐ vô thời hạn: cần 45 ngày
    r_indef_ok = check_resignation_notice_rule("indefinite", date(2024, 1, 1), None, date(2026, 6, 1), date(2026, 7, 20))
    assert r_indef_ok["is_compliant"] is True and r_indef_ok["required_notice_days"] == 45


def test_compute_contract_diff():
    old_c = {"contract_type": "probation", "position_title": "Dev", "salary": 12_000_000, "valid_from": "2026-01-01", "valid_to": "2026-02-28"}
    new_c = {"contract_type": "fixed_term", "position_title": "Dev", "salary": 15_000_000, "valid_from": "2026-03-01", "valid_to": "2027-02-28"}
    diff = compute_contract_diff(old_c, new_c)
    assert diff["has_previous"] is True
    assert diff["salary_increase_pct"] == 25.0
    assert len(diff["changes"]) == 4
