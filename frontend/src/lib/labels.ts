export const ROLE_LABELS: Record<string, string> = {
  director: "Ban Giám đốc",
  dept_manager: "Trưởng phòng",
  hr_admin: "Chuyên viên Nhân sự (HR)",
  employee: "Nhân viên",
  emp_and_manager: "Nhân sự & Trưởng phòng xác nhận",
};

export const STATUS_LABELS: Record<string, string> = {
  active: "Đang hiệu lực",
  probation: "Đang thử việc",
  resigned: "Đã nghỉ việc",
  pending: "Chờ phê duyệt",
  pending_review: "Chờ Nhân sự & Trưởng phòng xác nhận",
  feedback_requested: "Có phản hồi sai thông tin (Chờ HR sửa)",
  pending_approval: "Chờ Ban Giám đốc duyệt",
  sign_declined: "Đã từ chối ký",
  approved: "Đã phê duyệt",
  rejected: "Đã từ chối",
  expired: "Đã hết hạn",
  terminated: "Đã chấm dứt",
  draft: "Bản nháp",
};

export const EMP_STATUS_LABELS: Record<string, string> = {
  active: "Chính thức",
  probation: "Đang thử việc",
  resigned: "Đã nghỉ việc",
};

export const CONTRACT_TYPE_LABELS: Record<string, string> = {
  probation: "Hợp đồng Thử việc",
  fixed_term: "HĐ Xác định thời hạn",
  indefinite: "HĐ Không xác định thời hạn",
};

export const REQUEST_TYPE_LABELS: Record<string, string> = {
  contract_new: "Tạo / Cấp mới Hợp đồng",
  contract_renew: "Gia hạn Hợp đồng",
  movement: "Điều chuyển / Bổ nhiệm",
  salary_proposal: "Đề xuất điều chỉnh lương (TP → GĐ)",
  retroactive_fix: "Điều chỉnh hồi tố lịch sử",
  offboarding: "Chấm dứt HĐLĐ (Nghỉ việc)",
  rehire: "Tuyển dụng lại",
};

export const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  onboard: "Tiếp nhận nhân sự mới",
  probation_to_official: "Chuyển chính thức",
  transfer: "Điều chuyển phòng ban",
  promotion: "Bổ nhiệm / Thăng cấp",
  retroactive_fix: "Cập nhật hồi tố lịch sử",
};

export const LEAVE_TYPE_LABELS: Record<string, string> = {
  voluntary: "Nghỉ việc theo nguyện vọng",
  terminated: "Chấm dứt hợp đồng lao động",
  unauthorized_absence: "Nghỉ việc không báo trước",
};

export const EDU_LEVEL_LABELS: Record<string, string> = {
  manager_statutory: "Quản lý DN theo luật định (≤180 ngày)",
  college_plus: "Cao đẳng / Đại học trở lên (≤60 ngày)",
  vocational: "Trung cấp / Kỹ thuật viên (≤30 ngày)",
  other: "Công việc khác (≤6 ngày)",
};

export const EXTRACTION_SOURCE_LABELS: Record<string, string> = {
  qr: "Quét mã QR CCCD",
  gemini: "Trích xuất AI",
  manual: "Nhập thủ công",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  SEED_INITIALIZED: "Khởi tạo dữ liệu hệ thống",
  USER_LOGIN: "Đăng nhập hệ thống",
  CHANGE_PASSWORD: "Đổi mật khẩu cá nhân",
  CREATE_USER_ACCOUNT: "Cấp mới tài khoản đăng nhập",
  RESET_USER_PASSWORD: "Cấp lại mật khẩu tạm thời",
  TOGGLE_USER_ACTIVE: "Thay đổi trạng thái khóa/mở tài khoản",
  CHANGE_USER_ROLE: "Thay đổi vai trò người dùng",
  USER_REGISTER: "Đăng ký tài khoản mới",
  CREATE_MAGIC_LINK: "Tạo đường dẫn tiếp nhận (Magic Link)",
  VIEW_ONBOARDING_ATTACHMENT: "Tra cứu tệp đính kèm hồ sơ ứng viên",
  APPROVE_ONBOARDING: "Duyệt tiếp nhận & cấp mã nhân sự chính thức",
  REJECT_ONBOARDING: "Từ chối hồ sơ tiếp nhận ứng viên",
  CREATE_CANDIDATE_OFFER: "Trưởng phòng đề xuất ứng viên và mức lương",
  REVISE_CANDIDATE_OFFER: "Trưởng phòng sửa đề xuất ứng viên bị trả lại",
  DECIDE_CANDIDATE_OFFER: "Giám đốc xử lý đề xuất ứng viên",
  RESEND_CANDIDATE_OFFER_LINK: "Phát hành lại liên kết tiếp nhận đã duyệt",
  VIEW_EMPLOYEE_DETAIL: "Tra cứu chi tiết hồ sơ nhân sự",
  UPDATE_EMPLOYEE_INFO: "Cập nhật thông tin hành chính nhân sự",
  CREATE_CONTRACT_REQUEST: "Trình duyệt hợp đồng lao động",
  EMPLOYEE_CONFIRM_CONTRACT: "Nhân sự xác nhận thông tin & mức lương hợp đồng",
  MANAGER_CONFIRM_CONTRACT: "Trưởng phòng xác nhận thông tin & mức lương hợp đồng",
  CONTRACT_FEEDBACK_REQUESTED: "Gửi phản hồi ngược báo sai thông tin hợp đồng",
  REVISE_CONTRACT_AFTER_FEEDBACK: "HR chỉnh sửa & gửi lại hợp đồng sau phản hồi",
  DECLINE_SIGN_CONTRACT: "Từ chối ký hợp đồng (có lý do)",
  SIMULATED_ESIGN_CONTRACT: "Nhân viên ký xác nhận hợp đồng điện tử",
  ESIGN_CONTRACT_SHA256: "Ký xác thực hợp đồng điện tử (SHA-256)",
  UPDATE_SYSTEM_CONFIG: "Cập nhật tham số cấu hình hệ thống",
  PROPOSE_MOVEMENT: "Đề xuất điều chuyển / bổ nhiệm",
  PROPOSE_SALARY_ADJUSTMENT: "Trưởng phòng đề xuất điều chỉnh lương",
  DIRECTOR_APPROVE_SALARY_PROPOSAL: "Giám đốc duyệt và chốt mức lương đề xuất",
  HR_CONFIRM_SALARY_PROPOSAL: "HR đồng ý & ban hành Phụ lục điều chỉnh lương",
  APPLY_LEGAL_RULE_REVISION: "Áp dụng thay đổi Bộ luật (lưu vết bất biến)",
  DISMISS_LEGAL_PROPOSAL: "Ghi nhận bỏ qua đề xuất luật (lưu vết bất biến)",
  EVALUATE_PROBATION_PASS: "Đánh giá ĐẠT thử việc & Trình ký HĐ chính thức (Điều 27 K1)",
  EVALUATE_PROBATION_FAIL: "Đánh giá KHÔNG ĐẠT thử việc & Mở bàn giao (Điều 27 K2)",
  EMPLOYEE_RESIGNATION_REQUEST: "Gửi đơn đề xuất xin nghỉ việc",
  INITIATE_OFFBOARDING_CHECKLIST: "Khởi tạo danh mục bàn giao nghỉ việc",
  SUBMIT_OFFBOARDING: "Trình duyệt thủ tục chấm dứt hợp đồng",
  PROPOSE_REHIRE: "Đề xuất tuyển dụng lại nhân sự cũ",
  APPROVE_CONTRACT_NEW: "Phê duyệt hợp đồng lao động mới",
  APPROVE_CONTRACT_RENEW: "Phê duyệt gia hạn hợp đồng",
  APPROVE_MOVEMENT: "Phê duyệt quyết định điều chuyển / bổ nhiệm",
  APPROVE_RETROACTIVE_FIX: "Phê duyệt điều chỉnh hồi tố",
  APPROVE_OFFBOARDING: "Phê duyệt hoàn tất nghỉ việc & lưu trữ",
  APPROVE_REHIRE: "Phê duyệt tuyển dụng lại (Đợt làm việc mới)",
  REJECT_REQUEST: "Từ chối yêu cầu phê duyệt",
};

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  system: "Hệ thống",
  user: "Tài khoản",
  employee: "Hồ sơ nhân sự",
  onboarding_token: "Liên kết tiếp nhận",
  contract: "Hợp đồng lao động",
  approval_request: "Yêu cầu phê duyệt",
  legal_rulebook: "Bộ luật & Quy chuẩn Pháp lý",
};

export function formatVND(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === "") return "Chưa cập nhật";
  const n = Number(amount);
  if (Number.isNaN(n)) return String(amount);
  return n.toLocaleString("vi-VN") + " VNĐ";
}

const VN_DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

function readThreeDigits(num: number, showZeroHundreds: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const ones = num % 10;
  const parts: string[] = [];

  if (hundreds > 0 || showZeroHundreds) {
    parts.push(`${VN_DIGITS[hundreds]} trăm`);
  }
  if (tens > 1) {
    parts.push(`${VN_DIGITS[tens]} mươi`);
    if (ones === 1) parts.push("mốt");
    else if (ones === 4) parts.push("tư");
    else if (ones === 5) parts.push("lăm");
    else if (ones > 0) parts.push(VN_DIGITS[ones]);
  } else if (tens === 1) {
    parts.push("mười");
    if (ones === 5) parts.push("lăm");
    else if (ones > 0) parts.push(VN_DIGITS[ones]);
  } else if (ones > 0) {
    if (hundreds > 0 || showZeroHundreds) parts.push("linh");
    parts.push(VN_DIGITS[ones]);
  }
  return parts.join(" ");
}

/** Đọc số tiền VNĐ thành chữ tiếng Việt chuẩn (VD: 15000000 -> "Mười lăm triệu đồng"). */
export function numberToVietnameseWords(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === "") return "";
  const raw = Math.floor(Math.abs(Number(amount)));
  if (Number.isNaN(raw)) return "";
  if (raw === 0) return "Không đồng";

  const units = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];
  const groups: number[] = [];
  let n = raw;
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const showZeroHundreds = i < groups.length - 1;
    const text = readThreeDigits(g, showZeroHundreds);
    parts.push(units[i] ? `${text} ${units[i]}` : text);
  }

  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  const prefix = Number(amount) < 0 ? "Âm " : "";
  return prefix + joined.charAt(0).toUpperCase() + joined.slice(1) + " đồng";
}

export function formatApprovalPayload(
  rawPayload: Record<string, any> | string | null | undefined,
  departments: { id: string; name: string }[],
  positions: { id: string; title: string }[]
): { label: string; value: string }[] {
  if (!rawPayload) return [];
  let payload: Record<string, any>;
  if (typeof rawPayload === "string") {
    try {
      payload = JSON.parse(rawPayload);
    } catch {
      return [{ label: "Nội dung", value: rawPayload }];
    }
  } else {
    payload = rawPayload;
  }
  if (!payload || typeof payload !== "object") return [];
  const items: { label: string; value: string }[] = [];

  if (payload.contract_code) items.push({ label: "Mã hợp đồng", value: String(payload.contract_code) });
  if (payload.contract_type) {
    items.push({ label: "Loại hợp đồng", value: CONTRACT_TYPE_LABELS[payload.contract_type] || String(payload.contract_type) });
  }
  if (payload.movement_type) {
    items.push({ label: "Hình thức biến động", value: MOVEMENT_TYPE_LABELS[payload.movement_type] || String(payload.movement_type) });
  }
  if (payload.evaluation_score !== undefined) {
    items.push({ label: "Điểm đánh giá thử việc", value: `${payload.evaluation_score}/100 điểm` });
  }
  if (payload.official_contract_type) {
    const dur = payload.official_contract_type === "indefinite" ? "Vô thời hạn" : `${payload.official_duration_months || 12} tháng`;
    items.push({
      label: "HĐ chính thức phát hành",
      value: `${CONTRACT_TYPE_LABELS[payload.official_contract_type] || payload.official_contract_type} (${dur})`,
    });
  }
  if (payload.from_department_id) {
    const fd = departments.find((x) => x.id === payload.from_department_id);
    const fp = payload.from_position_id ? positions.find((x) => x.id === payload.from_position_id) : null;
    items.push({
      label: "Từ phòng ban / vị trí",
      value: `${fd ? fd.name : "Hiện tại"}${fp ? ` • ${fp.title}` : ""}${payload.from_level_name ? ` (${payload.from_level_name})` : ""}`,
    });
  }
  if (payload.department_id) {
    const d = departments.find((x) => x.id === payload.department_id);
    items.push({ label: payload.from_department_id ? "Sang phòng ban mới" : "Phòng ban", value: d ? d.name : "Theo hồ sơ" });
  }
  if (payload.position_id) {
    const p = positions.find((x) => x.id === payload.position_id);
    items.push({ label: payload.from_position_id ? "Sang vị trí mới" : "Chức danh / Vị trí", value: p ? p.title : "Theo hồ sơ" });
  }
  if (payload.level_name) items.push({ label: "Cấp bậc", value: String(payload.level_name) });
  if (payload.old_salary !== undefined && Number(payload.old_salary) > 0) {
    items.push({ label: "Mức lương hiện tại", value: formatVND(payload.old_salary) });
  }
  if (payload.salary !== undefined) items.push({ label: "Mức lương đề xuất", value: formatVND(payload.salary) });
  if (payload.salary_increase_pct !== undefined && Number(payload.salary_increase_pct) !== 0) {
    const pct = Number(payload.salary_increase_pct);
    items.push({ label: "Tỷ lệ thay đổi lương", value: `${pct > 0 ? "+" : ""}${pct}%` });
  }
  if (payload.confirmation_deadline) {
    items.push({ label: "Hạn xác nhận", value: new Date(payload.confirmation_deadline).toLocaleString("vi-VN") });
  }
  if (payload.valid_from) items.push({ label: "Ngày hiệu lực", value: String(payload.valid_from) });
  if (payload.hire_date) items.push({ label: "Ngày nhận việc lại", value: String(payload.hire_date) });
  if (payload.leave_date) items.push({ label: "Ngày nghỉ việc", value: String(payload.leave_date) });
  if (payload.leave_type) {
    items.push({ label: "Hình thức nghỉ", value: LEAVE_TYPE_LABELS[payload.leave_type] || String(payload.leave_type) });
  }
  if (payload.nda_months) items.push({ label: "Thời hạn bảo mật NDA", value: `${payload.nda_months} tháng` });
  if (payload.is_retroactive) items.push({ label: "Ghi nhận hồi tố", value: "Có (Điều chỉnh mốc quá khứ)" });
  if (payload.reason) items.push({ label: "Lý do / Ghi chú", value: String(payload.reason) });
  if (payload.leave_reason) items.push({ label: "Lý do nghỉ việc", value: String(payload.leave_reason) });

  return items;
}

export function formatAuditDetails(rawDetails: Record<string, any> | string | null | undefined): string {
  if (!rawDetails) return "—";
  let details: Record<string, any>;
  if (typeof rawDetails === "string") {
    try {
      details = JSON.parse(rawDetails);
    } catch {
      return rawDetails;
    }
  } else {
    details = rawDetails;
  }
  if (!details || typeof details !== "object") return "—";
  const parts: string[] = [];
  if (details.email) parts.push(`Email: ${details.email}`);
  if (details.employee_code) parts.push(`Mã NV: ${details.employee_code}`);
  if (details.contract_code) parts.push(`Mã HĐ: ${details.contract_code}`);
  if (details.required_role) parts.push(`Cấp duyệt: ${ROLE_LABELS[details.required_role] || details.required_role}`);
  if (details.movement_type) parts.push(`Loại: ${MOVEMENT_TYPE_LABELS[details.movement_type] || details.movement_type}`);
  if (details.salary) parts.push(`Lương: ${formatVND(details.salary)}`);
  if (details.proposed_leave_date) parts.push(`Dự kiến nghỉ: ${details.proposed_leave_date}`);
  if (details.notice_check) parts.push(`${details.notice_check}`);
  if (details.reason) parts.push(`Lý do: ${details.reason}`);
  if (details.note) parts.push(`${details.note}`);
  if (details.signed_at) parts.push(`Thời điểm ký: ${new Date(details.signed_at).toLocaleString("vi-VN")}`);
  return parts.length > 0 ? parts.join(" • ") : "Thao tác nghiệp vụ hoàn tất";
}

export const CHECKLIST_CATEGORY_LABELS: Record<string, string> = {
  IT: "Công nghệ Thông tin (IT)",
  HR: "Nhân sự & Hành chính",
  FINANCE: "Tài chính & Kế toán",
  DEPT: "Phòng ban chuyên môn",
};

export function formatDiffValue(field: string, val: any): string {
  if (val === null || val === undefined || val === "" || val === "Không xác định") {
    return field === "valid_to" ? "Vô thời hạn" : "Không xác định";
  }
  if (field === "contract_type") {
    return CONTRACT_TYPE_LABELS[String(val)] || String(val);
  }
  if (field === "salary") {
    return formatVND(val);
  }
  return String(val);
}
