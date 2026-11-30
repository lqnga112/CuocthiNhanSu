import json
import logging
from datetime import datetime, timezone
from typing import Any
from google import genai
from google.genai import types
from app.config import settings

logger = logging.getLogger(__name__)

# Danh sách nguồn văn bản mẫu mô phỏng dữ liệu crawl từ Cổng thông tin điện tử VBPL (vbpl.vn)
MOCK_CRAWL_UPDATES = [
    {
        "source_code": "74/2024/NĐ-CP",
        "detected_title": "Nghị định 74/2024/NĐ-CP quy định mức lương tối thiểu đối với người lao động làm việc theo HĐLĐ",
        "detected_source_url": "https://vbpl.vn/tw/Pages/vbpq-toanvan.aspx?ItemID=168230",
        "affected_article": "Điều 3 - Mức lương tối thiểu vùng",
        "current_rule_summary": "Vùng I: 4.680.000 đồng/tháng (theo NĐ 38/2022/NĐ-CP). Lương thử việc tối thiểu 85% lương chính thức và không được thấp hơn lương tối thiểu vùng.",
        "proposed_new_rule": "Điều chỉnh mức lương tối thiểu Vùng I lên 4.960.000 đồng/tháng (+6%). Mức lương thử việc 85% tại Vùng I (Hà Nội/TP.HCM) bắt buộc ≥ 4.960.000 đồng.",
        "ai_analysis": "Chính phủ đã ban hành Nghị định 74/2024/NĐ-CP tăng mức lương tối thiểu vùng thêm trung bình 6%. Doanh nghiệp đóng trên địa bàn Vùng I bắt buộc phải điều chỉnh sàn lương đóng BHXH và đảm bảo mức lương thử việc (Điều 26 BLLĐ 2019) sau khi áp dụng tỷ lệ 85% không được thấp hơn 4.960.000 VNĐ.",
        "severity": "high",
    },
    {
        "source_code": "45/2019/QH14",
        "detected_title": "Dự thảo sửa đổi Luật Việc làm & Hướng dẫn thi hành Điều 35 BLLĐ 2019 về thời hạn báo trước",
        "detected_source_url": "https://vbpl.vn/tw/Pages/vbpq-timkiem.aspx?Keyword=45/2019/QH14",
        "affected_article": "Điều 35 Khoản 1 - Quyền đơn phương chấm dứt hợp đồng lao động của người lao động",
        "current_rule_summary": "Người lao động làm việc theo HĐLĐ không xác định thời hạn phải báo trước ít nhất 45 ngày; HĐLĐ từ 12-36 tháng báo trước ít nhất 30 ngày; HĐLĐ dưới 12 tháng báo trước ít nhất 03 ngày làm việc.",
        "proposed_new_rule": "Bổ sung quy định rõ ràng về hình thức gửi thông báo nghỉ việc qua phương tiện điện tử có xác thực (Email công ty / Hệ thống nhân sự số) có giá trị tương đương văn bản giấy kể từ thời điểm hệ thống ghi nhận.",
        "ai_analysis": "Hướng dẫn mới chuẩn hóa quy trình tiếp nhận đơn xin nghỉ việc số hóa, giảm thiểu rủi ro tranh chấp về thời điểm tính thời hạn báo trước quy định tại Điều 35 BLLĐ 2019.",
        "severity": "medium",
    }
]

def analyze_legal_diff_with_gemini(
    law_code: str,
    law_title: str,
    raw_document_snippet: str,
    current_rulebook_summary: str
) -> dict[str, Any]:
    """
    Sử dụng Gemini 2.5 Flash để đối chiếu văn bản luật mới crawl về so với Rulebook hiện tại
    """
    if not settings.gemini_api_key:
        return {
            "affected_article": "Điều luật điều chỉnh chung",
            "current_rule_summary": current_rulebook_summary[:200] if current_rulebook_summary else "Quy định hiện hành",
            "proposed_new_rule": "Cập nhật tham số theo văn bản pháp luật mới phát hiện",
            "ai_analysis": "Hệ thống phát hiện văn bản mới có hiệu lực trên Cổng thông tin điện tử Quốc gia. Cần thẩm tra cập nhật vào Rulebook thẩm định.",
            "severity": "medium"
        }

    client = genai.Client(api_key=settings.gemini_api_key)
    prompt = f"""
Bạn là Chuyên gia Cố vấn Pháp chế Doanh nghiệp & AI Compliance Officer của TalentFlow AI.
Hãy phân tích và đối chiếu văn bản pháp luật mới dưới đây với Quy tắc thẩm định hợp đồng lao động hiện tại của công ty:

[VĂN BẢN MỚI PHÁT HIỆN TỪ CỔNG VBPL QUỐC GIA]
- Mã văn bản: {law_code}
- Tiêu đề: {law_title}
- Nội dung trích xuất:
{raw_document_snippet}

[QUY TẮC HIỆN HÀNH CỦA DOANH NGHIỆP TRONG RULEBOOK]
{current_rulebook_summary}

Yêu cầu đầu ra dạng JSON thuần túy (không markdown formatting, không ```json):
{{
  "affected_article": "<Tên điều khoản bị tác động, vd: Điều 26 - Tiền lương thử việc>",
  "current_rule_summary": "<Tóm tắt quy định hiện hành trong hệ thống>",
  "proposed_new_rule": "<Đề xuất điều chỉnh quy tắc thẩm định mới>",
  "ai_analysis": "<Phân tích chi tiết của AI: Tại sao thay đổi, rủi ro pháp lý nếu không sửa đổi, tác động tới chi phí/hợp đồng của công ty>",
  "severity": "<high | medium | low>"
}}
"""
    models_to_try = list(dict.fromkeys([settings.gemini_model, settings.gemini_fallback_model, "gemini-3.5-flash-lite"]))
    for m in models_to_try:
        try:
            resp = client.models.generate_content(
                model=m,
                contents=prompt,
                config=types.GenerateContentConfig(response_mime_type="application/json")
            )
            parsed = json.loads(resp.text)
            return parsed
        except Exception as e:
            logger.warning(f"Lỗi phân tích Gemini model {m}: {e}")
            continue

    return {
        "affected_article": "Quy chuẩn Bộ luật Lao động",
        "current_rule_summary": current_rulebook_summary[:200] if current_rulebook_summary else "Quy định hiện hành",
        "proposed_new_rule": "Tự động điều chỉnh tham số theo nghị định mới",
        "ai_analysis": "Phân tích tự động: Văn bản mới có hiệu lực điều chỉnh chế độ lao động, cần rà soát cập nhật.",
        "severity": "medium"
    }
