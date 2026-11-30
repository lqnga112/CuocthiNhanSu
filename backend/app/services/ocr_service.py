import hashlib
import json
import re
from pathlib import Path
from typing import Any
from pydantic import BaseModel, Field
from app.config import settings

# Cache chỉ bật khi DEMO_MODE=true với dữ liệu mẫu; tắt hoàn toàn với dữ liệu thật (chứa PII)
_DEMO_OCR_CACHE: dict[str, dict[str, Any]] = {}

VALID_PROVINCE_CODES = {
    f"{i:03d}" for i in range(1, 97)
}


class CCCDExtractionSchema(BaseModel):
    full_name: str = Field(description="Họ và tên hoặc 'Chưa đủ dữ liệu'")
    national_id: str = Field(description="Số CCCD 12 chữ số hoặc 'Chưa đủ dữ liệu'")
    dob: str = Field(description="YYYY-MM-DD hoặc 'Chưa đủ dữ liệu'")
    gender: str = Field(description="Nam, Nữ hoặc 'Chưa đủ dữ liệu'")
    hometown: str = Field(description="Quê quán hoặc 'Chưa đủ dữ liệu'")
    permanent_address: str = Field(description="Nơi thường trú hoặc 'Chưa đủ dữ liệu'")
    issue_date: str = Field(description="YYYY-MM-DD hoặc 'Chưa đủ dữ liệu'")
    id_expiry_date: str = Field(description="YYYY-MM-DD hoặc 'Chưa đủ dữ liệu'")
    phone: str = Field(description="Số điện thoại hoặc 'Chưa đủ dữ liệu'")
    email: str = Field(description="Email hoặc 'Chưa đủ dữ liệu'")
    education: str = Field(description="Trình độ học vấn hoặc 'Chưa đủ dữ liệu'")


def _empty_extraction_data() -> dict[str, str]:
    return {field: "Chưa đủ dữ liệu" for field in CCCDExtractionSchema.model_fields}


def _normalize_date_str(val: str) -> str:
    s = (val or "").strip()
    if not s or s == "Chưa đủ dữ liệu":
        return "Chưa đủ dữ liệu"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return s
    m = re.fullmatch(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", s)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        return f"{y:04d}-{mo:02d}-{d:02d}"
    return s


def _normalize_ocr_payload(parsed: dict[str, Any]) -> dict[str, str]:
    out = _empty_extraction_data()
    for k in out:
        val = parsed.get(k)
        if isinstance(val, str) and val.strip():
            out[k] = val.strip()
    if out["national_id"] != "Chưa đủ dữ liệu":
        digits = re.sub(r"\D", "", out["national_id"])
        if digits:
            out["national_id"] = digits
    for dk in ("dob", "issue_date", "id_expiry_date"):
        out[dk] = _normalize_date_str(out[dk])
    g = out["gender"].lower()
    if g in ("nam", "male", "m"):
        out["gender"] = "Nam"
    elif g in ("nữ", "nu", "female", "f"):
        out["gender"] = "Nữ"
    return out


def validate_cccd_deep(national_id: str, dob: str | None = None, gender: str | None = None) -> dict[str, Any]:
    """
    Validate sâu số CCCD 12 số Việt Nam:
    - Đúng 12 chữ số
    - 3 số đầu: mã tỉnh (001-096)
    - Số thứ 4: thế kỷ + giới tính (0/1: 19xx Nam/Nữ, 2/3: 20xx Nam/Nữ)
    - 2 số tiếp: 2 số cuối năm sinh
    """
    errors: list[str] = []
    cleaned = (national_id or "").strip()
    if not re.fullmatch(r"\d{12}", cleaned):
        errors.append("Số CCCD phải gồm đúng 12 chữ số.")
        return {"is_valid": False, "errors": errors}

    prov = cleaned[:3]
    if prov not in VALID_PROVINCE_CODES:
        errors.append(f"Mã tỉnh/thành '{prov}' trên CCCD không hợp lệ.")

    century_gender_digit = int(cleaned[3])
    expected_gender = "Nam" if century_gender_digit % 2 == 0 else "Nữ"
    century_map = {0: 1900, 1: 1900, 2: 2000, 3: 2000, 4: 2100, 5: 2100}
    century_base = century_map.get(century_gender_digit)
    if century_base is None:
        errors.append("Chữ số thứ 4 (thế kỷ/giới tính) trên CCCD không hợp lệ.")

    if gender and gender not in ("Chưa đủ dữ liệu", "") and gender != expected_gender:
        errors.append(f"Giới tính '{gender}' không khớp với mã số CCCD (kỳ vọng '{expected_gender}').")

    if dob and re.fullmatch(r"\d{4}-\d{2}-\d{2}", dob) and century_base is not None:
        year = int(dob[:4])
        expected_yy = f"{year % 100:02d}"
        if cleaned[4:6] != expected_yy or not (century_base <= year < century_base + 100):
            errors.append(f"Năm sinh '{year}' không khớp với mã năm sinh trên CCCD.")

    return {"is_valid": len(errors) == 0, "errors": errors}


def _get_genai_client():
    if not settings.gemini_api_key:
        return None
    from google import genai
    return genai.Client(api_key=settings.gemini_api_key)


def extract_document_with_gemini(file_bytes: bytes, mime_type: str, is_demo_sample: bool = False) -> dict[str, Any]:
    file_hash = hashlib.sha256(file_bytes).hexdigest()
    if settings.demo_mode and is_demo_sample and file_hash in _DEMO_OCR_CACHE:
        cached = dict(_DEMO_OCR_CACHE[file_hash])
        cached["cached"] = True
        return cached

    client = _get_genai_client()
    if client is None:
        return {
            "extraction_source": "manual",
            "warning": "Chưa cấu hình GEMINI_API_KEY. Vui lòng nhập tay hoặc kiểm tra .env.",
            "data": _empty_extraction_data(),
            "cached": False,
        }

    from google.genai import types
    prompt = (
        "Bạn là hệ thống OCR trích xuất thông tin từ ảnh Căn cước công dân (CCCD) hoặc CV Việt Nam. "
        "Hãy đọc kỹ các dòng chữ trên ảnh (kể cả khi ảnh hơi nghiêng): "
        "Họ và tên (full_name), Số định danh/CCCD 12 chữ số viết liền không dấu cách (national_id), "
        "Ngày sinh định dạng YYYY-MM-DD (dob), Giới tính 'Nam' hoặc 'Nữ' (gender), "
        "Quê quán (hometown), Nơi thường trú (permanent_address), "
        "Ngày cấp YYYY-MM-DD (issue_date), Có giá trị đến YYYY-MM-DD (id_expiry_date). "
        "Chỉ trích xuất thông tin nhìn thấy rõ trong tài liệu; trường nào không có trên ảnh thì trả về 'Chưa đủ dữ liệu'."
    )

    last_err = None
    models_to_try = list(dict.fromkeys([settings.gemini_model, settings.gemini_fallback_model, "gemini-3.5-flash-lite"]))
    for model_name in models_to_try:
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=[
                    types.Part.from_bytes(data=file_bytes, mime_type=mime_type),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    temperature=0.0,
                    response_mime_type="application/json",
                    response_schema=CCCDExtractionSchema,
                ),
            )
            parsed = _normalize_ocr_payload(json.loads(resp.text))
            result = {
                "extraction_source": "gemini",
                "model_used": model_name,
                "data": parsed,
                "cached": False,
            }
            if settings.demo_mode and is_demo_sample:
                _DEMO_OCR_CACHE[file_hash] = result
            return result
        except Exception as exc:
            last_err = str(exc)

    return {
        "extraction_source": "manual",
        "warning": f"AI fallback tạm thời không khả dụng ({last_err}). Vui lòng dùng form nhập tay.",
        "data": _empty_extraction_data(),
        "cached": False,
    }


def explain_legal_and_diff(audit_result: dict[str, Any], diff_result: dict[str, Any]) -> str:
    client = _get_genai_client()
    if client is None:
        if audit_result["is_compliant"]:
            return "Hợp đồng tuân thủ các quy tắc kiểm tra Điều 20, 25, 26 BLLĐ 2019 (chỉ mang tính hỗ trợ, cần chuyên gia/GTS rà soát)."
        msgs = "; ".join(v["message"] for v in audit_result["violations"])
        return f"Phát hiện điểm cần lưu ý: {msgs}"

    from google.genai import types
    prompt = (
        "Dựa DUY NHẤT trên kết quả kiểm tra pháp lý và chênh lệch hợp đồng JSON dưới đây, "
        "hãy viết 2-3 câu tiếng Việt ngắn gọn, rõ ràng cho HR và Quản lý. "
        "Không bịa thêm điều luật ngoài dữ liệu được cung cấp.\n"
        f"Audit: {json.dumps(audit_result, ensure_ascii=False, default=str)}\n"
        f"Diff: {json.dumps(diff_result, ensure_ascii=False, default=str)}"
    )
    models_to_try = list(dict.fromkeys([settings.gemini_model, settings.gemini_fallback_model, "gemini-3.5-flash-lite"]))
    for model_name in models_to_try:
        try:
            resp = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.0),
            )
            return resp.text.strip()
        except Exception:
            continue
    return "Không thể tạo giải thích AI lúc này; vui lòng xem trực tiếp danh sách cảnh báo quy tắc."


def summarize_rehire_risk(flags: dict[str, Any]) -> str:
    if not any([flags.get("unauthorized_absence"), flags.get("active_nda"), flags.get("unreturned_assets")]):
        return "Không ghi nhận cờ rủi ro từ đợt làm việc trước (Thông tin mang tính tham khảo)."
    client = _get_genai_client()
    if client is None:
        parts = []
        if flags.get("unauthorized_absence"):
            parts.append("từng nghỉ ngang không báo trước")
        if flags.get("active_nda"):
            parts.append("NDA đợt cũ vẫn còn hiệu lực")
        if flags.get("unreturned_assets"):
            parts.append(f"còn {len(flags['unreturned_assets'])} tài sản chưa thu hồi")
        return "Cảnh báo tham khảo: Nhân sự " + ", ".join(parts) + "."

    from google.genai import types
    prompt = (
        "Viết 1-2 câu tiếng Việt ngắn gọn tóm tắt các cờ rủi ro tuyển lại (Rehire Risk) sau đây. "
        "Ghi rõ đây chỉ là thông tin tham khảo cho người duyệt.\n"
        f"Flags: {json.dumps(flags, ensure_ascii=False, default=str)}"
    )
    try:
        resp = client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.0),
        )
        return resp.text.strip()
    except Exception:
        return "Có cờ rủi ro từ đợt làm việc trước (tham khảo chi tiết các cờ bên dưới)."
