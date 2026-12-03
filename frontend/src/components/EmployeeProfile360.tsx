"use client";

import { useState } from "react";
import { apiFetch, AuthUser } from "@/lib/api";
import { exportContractDocx } from "@/lib/docx-export";
import {
  CHECKLIST_CATEGORY_LABELS,
  CONTRACT_TYPE_LABELS,
  formatDiffValue,
  formatVND,
  MOVEMENT_TYPE_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
} from "@/lib/labels";
import {
  AlertTriangle, Briefcase, Calendar, CheckCircle2, Clock, Edit3, Eye, FileCheck2,
  FileDown, History, Lock, MessageSquareWarning, PenTool, RefreshCw, ShieldAlert, Sparkles, TrendingUp, UserX, Wallet, XCircle,
} from "lucide-react";
import SignatureModal from "@/components/SignatureModal";
import SlideOverDrawer from "@/components/SlideOverDrawer";
import ContractPreviewModal, { A4ContractPreviewData, ContractDocumentSheet } from "@/components/ContractPreviewModal";
import MoneyInput from "@/components/MoneyInput";

interface EmployeeProfile360Props {
  user: AuthUser;
  meta: {
    departments: { id: string; code: string; name: string }[];
    positions: { id: string; code: string; title: string; department_id?: string | null; required_education_level: string; is_management_role: boolean }[];
  };
  empDetail: any;
  timelineData: { timeline: any[]; snapshot: any | null };
  asOfDate: string;
  onChangeAsOf: (dateStr: string) => void;
  onRefreshEmployee: (id: string, asOf?: string) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  showToast: (msg: string) => void;
}

const CONTRACT_TYPE_LABEL: Record<string, string> = {
  probation: "Hợp đồng Thử việc",
  fixed_term: "HĐ Xác định thời hạn",
  indefinite: "HĐ Không xác định thời hạn",
};

const EDU_TIER_LABEL: Record<string, string> = {
  manager_statutory: "QL DN theo luật định (≤180n)",
  college_plus: "CĐ/ĐH trở lên (≤60n)",
  vocational: "Trung cấp/CNKT (≤30n)",
  other: "Công việc khác (≤6n)",
};

export default function EmployeeProfile360({
  user,
  meta,
  empDetail,
  timelineData,
  asOfDate,
  onChangeAsOf,
  onRefreshEmployee,
  onRefreshAll,
  showToast,
}: EmployeeProfile360Props) {
  const [subTab, setSubTab] = useState<"contracts" | "timeline" | "offboarding">("contracts");
  const [inlineContractId, setInlineContractId] = useState<string | null>(null);
  const [showInlineContract, setShowInlineContract] = useState(false);

  const [contractForm, setContractForm] = useState({
    contract_type: "probation",
    position_id: empDetail.employee?.position_id || meta.positions[0]?.id || "",
    salary: 15000000,
    base_salary_reference: 15000000,
    valid_from: new Date().toISOString().slice(0, 10),
    valid_to: "",
    is_foreign_or_elderly_exception: false,
    reason: "",
    confirmation_hours: 48,
  });
  const [auditPreview, setAuditPreview] = useState<any | null>(null);
  const [salaryConfirmChecked, setSalaryConfirmChecked] = useState<Record<string, boolean>>({});
  const [feedbackContract, setFeedbackContract] = useState<any | null>(null);
  const [feedbackNote, setFeedbackNote] = useState("");
  const [revisingContract, setRevisingContract] = useState<any | null>(null);
  const [reviseForm, setReviseForm] = useState({
    contract_type: "fixed_term",
    position_id: "",
    salary: 15000000,
    base_salary_reference: 15000000,
    valid_from: "",
    valid_to: "",
    is_foreign_or_elderly_exception: false,
    reason: "",
    confirmation_hours: 48,
  });
  const [declineSignTarget, setDeclineSignTarget] = useState<any | null>(null);
  const [declineSignReason, setDeclineSignReason] = useState("");
  const [salaryPropForm, setSalaryPropForm] = useState({
    proposed_salary: Number(empDetail.contracts?.[0]?.salary || 20000000),
    effective_date: new Date().toISOString().slice(0, 10),
    new_level_name: empDetail.employee?.level_name || "Middle",
    reason: "",
  });
  const approvedSalary = Number(empDetail.approved_salary || 0);
  const approvedBaseSalary = Number(empDetail.approved_base_salary_reference || approvedSalary);

  const getPositionsByDept = (deptId: string) => {
    const matched = meta.positions.filter((p) => p.department_id === deptId);
    return matched.length > 0 ? matched : meta.positions;
  };

  const defaultDeptId = empDetail.employee?.department_id || meta.departments[0]?.id || "";
  const transferTargetDept = meta.departments.find((d) => d.id !== defaultDeptId) || meta.departments[0];
  const transferDeptId = transferTargetDept?.id || defaultDeptId;
  const transferDeptPositions = getPositionsByDept(transferDeptId);

  const [movForm, setMovForm] = useState({
    movement_type: "transfer",
    department_id: transferDeptId,
    position_id: transferDeptPositions[0]?.id || "",
    level_name: empDetail.employee?.level_name || "Middle",
    salary: 20000000,
    valid_from: new Date().toISOString().slice(0, 10),
    reason: "",
  });

  const [offboardForm, setOffboardForm] = useState({
    leave_date: new Date().toISOString().slice(0, 10),
    leave_type: "voluntary",
    leave_reason: "",
    nda_months: 12,
  });
  const [noticePreview, setNoticePreview] = useState<any | null>(null);
  const [rehireRisk, setRehireRisk] = useState<any | null>(null);
  const [rehireForm, setRehireForm] = useState({
    hire_date: new Date().toISOString().slice(0, 10),
    department_id: meta.departments[0]?.id || "",
    position_id: meta.positions[1]?.id || meta.positions[0]?.id || "",
    level_name: "Middle",
    salary: 20000000,
    reason: "",
  });

  const [probEvalForm, setProbEvalForm] = useState({
    result: "pass" as "pass" | "fail",
    evaluation_score: 88,
    effective_date: new Date().toISOString().slice(0, 10),
    official_contract_type: "fixed_term",
    official_duration_months: 12,
    official_salary: Number(empDetail.contracts?.[0]?.base_salary_reference || empDetail.contracts?.[0]?.salary || 18000000),
    new_level_name: empDetail.employee?.level_name || "Junior",
    evaluation_note: "",
  });
  const [probEvalPreview, setProbEvalPreview] = useState<any | null>(null);
  const [signingContract, setSigningContract] = useState<any | null>(null);
  const [previewContract, setPreviewContract] = useState<any | null>(null);
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [salarySuggestion, setSalarySuggestion] = useState<any | null>(null);
  const [loadingSalary, setLoadingSalary] = useState(false);
  const [editingAdminInfo, setEditingAdminInfo] = useState(false);
  const [adminForm, setAdminForm] = useState({
    phone: empDetail.employee?.raw_phone || "",
    email: empDetail.employee?.email || "",
    permanent_address: empDetail.employee?.permanent_address || "",
    bank_account: empDetail.employee?.bank_account || "",
  });

  const emp = empDetail.employee;
  const isSalaryMasked = String(emp.current_salary_display || "").includes("*");
  const initials = emp.full_name
    .split(" ")
    .slice(-2)
    .map((w: string) => w[0])
    .join("")
    .toUpperCase();

  const completedCount = empDetail.checklist.filter((c: any) => c.is_completed).length;
  const totalChecklist = empDetail.checklist.length;
  const checklistPct = totalChecklist > 0 ? Math.round((completedCount / totalChecklist) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* HiBob-style Profile Hero Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="h-16 bg-gradient-to-r from-slate-900 via-blue-900 to-teal-800" />
        <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-blue-600 text-white font-bold text-xl shadow-md flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl font-bold text-slate-900">{emp.full_name}</h2>
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {emp.employee_code}
                </span>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                    emp.current_status === "active"
                      ? "bg-emerald-100 text-emerald-700"
                      : emp.current_status === "probation"
                      ? "bg-amber-100 text-amber-700"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {emp.current_status === "active"
                    ? "Chính thức"
                    : emp.current_status === "probation"
                    ? "Đang thử việc"
                    : "Đã nghỉ việc"}
                </span>
              </div>
              <p className="text-sm text-slate-600 mt-0.5">
                {emp.position_title} ({emp.level_name}) • {emp.department_name}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-xs">
            <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-slate-400">Số CCCD (Bảo mật)</div>
              <div className="font-mono font-semibold text-slate-800 mt-0.5 flex items-center gap-1">
                <Lock className="w-3 h-3 text-slate-400" /> {emp.national_id_display}
              </div>
            </div>
            <button
              onClick={() => setInfoDrawerOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-1.5 cursor-pointer transition"
              title="Nhấn để mở bảng phụ xem mức lương & thông tin chi tiết"
            >
              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Lương & Chi tiết Hồ sơ</span>
              <Eye className="w-3.5 h-3.5 text-emerald-600" />
            </button>
            <div className="px-3 py-2 rounded-xl bg-blue-50 border border-blue-200">
              <div className="text-blue-600">Vòng đời</div>
              <div className="font-bold text-blue-900 mt-0.5">{empDetail.periods.length} Đợt làm việc</div>
            </div>
            {(user.role === "hr_admin" || user.role === "director") && (
              <button
                onClick={() => {
                  setAdminForm({
                    phone: emp.raw_phone || "",
                    email: emp.email || "",
                    permanent_address: emp.permanent_address || "",
                    bank_account: emp.bank_account || "",
                  });
                  setEditingAdminInfo(!editingAdminInfo);
                }}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1.5 cursor-pointer transition"
              >
                <Edit3 className="w-3.5 h-3.5" /> Sửa thông tin liên hệ
              </button>
            )}
          </div>
        </div>

        {editingAdminInfo && (user.role === "hr_admin" || user.role === "director") && (
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Số điện thoại</label>
              <input
                value={adminForm.phone}
                onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Email công việc / cá nhân</label>
              <input
                value={adminForm.email}
                onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Tài khoản nhận lương</label>
              <input
                value={adminForm.bank_account}
                onChange={(e) => setAdminForm({ ...adminForm, bank_account: e.target.value })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                placeholder="Ngân hàng - Số TK"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Địa chỉ thường trú</label>
              <div className="flex gap-2">
                <input
                  value={adminForm.permanent_address}
                  onChange={(e) => setAdminForm({ ...adminForm, permanent_address: e.target.value })}
                  className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
                <button
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/employees/${emp.id}`, {
                        method: "PATCH",
                        body: JSON.stringify(adminForm),
                      });
                      setEditingAdminInfo(false);
                      showToast("Đã cập nhật thông tin hành chính nhân sự!");
                      await onRefreshEmployee(emp.id, asOfDate);
                      await onRefreshAll();
                    } catch (ex: unknown) {
                      showToast(ex instanceof Error ? ex.message : "Lỗi lưu thông tin");
                    }
                  }}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-3 py-1.5 rounded-lg cursor-pointer shrink-0"
                >
                  Lưu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sub-tabs */}
        <div className="px-6 border-t border-slate-200 flex gap-6 text-sm font-semibold">
          <button
            onClick={() => setSubTab("contracts")}
            className={`py-3 border-b-2 flex items-center gap-1.5 cursor-pointer transition ${
              subTab === "contracts" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <FileCheck2 className="w-4 h-4" /> Hợp đồng & Pháp lý ({empDetail.contracts.length})
          </button>
          <button
            onClick={() => setSubTab("timeline")}
            className={`py-3 border-b-2 flex items-center gap-1.5 cursor-pointer transition ${
              subTab === "timeline" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <History className="w-4 h-4" /> Quá trình công tác & Tra cứu lịch sử
          </button>
          <button
            onClick={() => setSubTab("offboarding")}
            className={`py-3 border-b-2 flex items-center gap-1.5 cursor-pointer transition ${
              subTab === "offboarding" ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <UserX className="w-4 h-4" /> Nghỉ việc, Bảo mật NDA & Tuyển lại
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: CONTRACTS & LEGAL ENGINE */}
      {subTab === "contracts" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">Danh sách Hợp đồng Lao động</h3>
            {empDetail.contracts.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">Chưa có hợp đồng nào được ghi nhận.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {empDetail.contracts.map((c: any) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl border border-slate-200 hover:border-blue-300 transition flex flex-wrap justify-between items-center gap-3 bg-slate-50/50"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900">{c.contract_code}</span>
                        {String(c.contract_code || "").startsWith("PL-") && (
                          <span className="text-xs px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-bold border border-purple-200">
                            Phụ lục điều chỉnh
                          </span>
                        )}
                        <span className="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                          {CONTRACT_TYPE_LABEL[c.contract_type] || c.contract_type}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                            c.status === "active"
                              ? "bg-emerald-100 text-emerald-700"
                              : c.status === "pending_review"
                              ? "bg-blue-100 text-blue-800"
                              : c.status === "feedback_requested"
                              ? "bg-orange-100 text-orange-800"
                              : c.status === "pending_approval"
                              ? "bg-amber-100 text-amber-700"
                              : c.status === "sign_declined"
                              ? "bg-red-100 text-red-700"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {STATUS_LABELS[c.status] || c.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600">
                        Vị trí: <b>{c.position_title}</b> • Mức lương:{" "}
                        <b className="text-emerald-700">{c.salary != null ? formatVND(c.salary) : emp.current_salary_display}</b> • Hiệu lực:{" "}
                        <b>{c.valid_from}</b> → <b>{c.valid_to || "Vô thời hạn"}</b>
                      </div>
                      {c.reason && <div className="text-xs text-slate-500 italic">Ghi chú: {c.reason}</div>}

                      {/* Tiến trình xác nhận 2 bên + Hạn xác nhận (Luồng Nhân sự & Trưởng phòng -> Giám đốc) */}
                      {(c.status === "pending_review" || c.status === "feedback_requested" || c.status === "pending_approval") && (
                        <div className="pt-1.5 space-y-2">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                                c.employee_confirmed_at
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-600 border border-slate-200"
                              }`}
                            >
                              {c.employee_confirmed_at ? "✓ Nhân sự đã xác nhận & đồng ý lương" : "⏳ Chờ Nhân sự xác nhận lương"}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                                c.manager_confirmed_at
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-600 border border-slate-200"
                              }`}
                            >
                              {c.manager_confirmed_at
                                ? `✓ Trưởng phòng đã xác nhận${c.manager_confirmed_by_name ? ` (${c.manager_confirmed_by_name})` : ""}`
                                : "⏳ Chờ Trưởng phòng xác nhận"}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                                c.status === "pending_approval"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-slate-100 text-slate-400"
                              }`}
                            >
                              {c.status === "pending_approval" ? "→ Đang chờ Giám đốc duyệt" : "→ Bước tiếp: Giám đốc duyệt"}
                            </span>
                            {c.confirmation_deadline && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                                  new Date(c.confirmation_deadline) < new Date()
                                    ? "bg-red-100 text-red-700"
                                    : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                Hạn xác nhận: {new Date(c.confirmation_deadline).toLocaleString("vi-VN")}
                              </span>
                            )}
                          </div>

                          {/* Khối phản hồi ngược nếu có sai thông tin */}
                          {c.status === "feedback_requested" && c.feedback_note && (
                            <div className="p-3 rounded-xl bg-orange-50 border border-orange-300 text-xs text-orange-950 space-y-1.5">
                              <div className="font-bold flex items-center gap-1.5 text-orange-900">
                                <MessageSquareWarning className="w-4 h-4 text-orange-600" />
                                Phản hồi sai thông tin từ {c.feedback_by_name || "Nhân sự / Trưởng phòng"}
                                {c.feedback_at && (
                                  <span className="font-normal text-[11px] text-orange-700">
                                    ({new Date(c.feedback_at).toLocaleString("vi-VN")})
                                  </span>
                                )}
                              </div>
                              <div className="italic">“{c.feedback_note}”</div>
                              {user.role === "hr_admin" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRevisingContract(c);
                                    setReviseForm({
                                      contract_type: c.contract_type,
                                      position_id: c.position_id,
                                      salary: Number(c.salary || 15000000),
                                      base_salary_reference: Number(c.base_salary_reference || c.salary || 15000000),
                                      valid_from: c.valid_from,
                                      valid_to: c.valid_to || "",
                                      is_foreign_or_elderly_exception: Boolean(c.is_foreign_or_elderly_exception),
                                      reason: c.reason || "",
                                      confirmation_hours: 48,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1.5 text-xs font-bold bg-orange-600 hover:bg-orange-700 text-white px-3 py-1.5 rounded-lg cursor-pointer transition mt-1"
                                >
                                  <Edit3 className="w-3.5 h-3.5" /> Chỉnh sửa &amp; Gửi lại xác nhận
                                </button>
                              )}
                            </div>
                          )}

                          {/* Hành động xác nhận thông tin & mức lương / Feedback ngược cho Nhân sự & Trưởng phòng */}
                          {c.status === "pending_review" &&
                            ((user.employee_id === emp.id && !c.employee_confirmed_at) ||
                              (user.role === "dept_manager" && user.employee_id !== emp.id && !c.manager_confirmed_at)) && (
                              <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 text-xs space-y-2">
                                <label className="flex items-start gap-2 cursor-pointer font-semibold text-blue-950">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(salaryConfirmChecked[c.id])}
                                    onChange={(e) =>
                                      setSalaryConfirmChecked({ ...salaryConfirmChecked, [c.id]: e.target.checked })
                                    }
                                    className="mt-0.5"
                                  />
                                  <span>
                                    Tôi đã kiểm tra thông tin hợp đồng và <b>xác nhận mức lương {formatVND(c.salary)} / tháng</b> là chính xác.
                                  </span>
                                </label>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!salaryConfirmChecked[c.id]) {
                                        showToast("Vui lòng tích chọn xác nhận mức lương trước khi đồng ý.");
                                        return;
                                      }
                                      try {
                                        const res = await apiFetch<any>(`/api/contracts/${c.id}/confirm-review`, {
                                          method: "POST",
                                          body: JSON.stringify({ action: "confirm", confirm_salary: true }),
                                        });
                                        showToast(res.message || "Đã xác nhận thông tin & mức lương!");
                                        await onRefreshEmployee(emp.id, asOfDate);
                                        await onRefreshAll();
                                      } catch (e: unknown) {
                                        showToast(e instanceof Error ? e.message : "Không thể xác nhận hợp đồng");
                                      }
                                    }}
                                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer transition"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Xác nhận thông tin &amp; mức lương
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFeedbackContract(c);
                                      setFeedbackNote("");
                                    }}
                                    className="inline-flex items-center gap-1.5 bg-orange-100 hover:bg-orange-200 text-orange-900 border border-orange-300 font-bold px-3 py-1.5 rounded-lg cursor-pointer transition"
                                  >
                                    <MessageSquareWarning className="w-3.5 h-3.5" /> Báo sai thông tin (Feedback ngược HR)
                                  </button>
                                </div>
                              </div>
                            )}
                        </div>
                      )}

                      {/* Lý do từ chối ký (nếu HR hoặc Nhân sự đã từ chối ký) */}
                      {(c.status === "sign_declined" || c.sign_decline_reason) && (
                        <div className="mt-1.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-0.5">
                          <div className="font-bold flex items-center gap-1.5 text-red-800">
                            <XCircle className="w-3.5 h-3.5 text-red-600" />
                            Đã từ chối ký hợp đồng
                            {c.sign_declined_by_name && (
                              <span> — Người từ chối: {c.sign_declined_by_name} ({ROLE_LABELS[c.sign_declined_by_role] || c.sign_declined_by_role})</span>
                            )}
                          </div>
                          <div>
                            <b>Lý do từ chối:</b> {c.sign_decline_reason}
                          </div>
                          {c.sign_declined_at && (
                            <div className="text-[11px] text-red-600">
                              Thời điểm: {new Date(c.sign_declined_at).toLocaleString("vi-VN")}
                            </div>
                          )}
                        </div>
                      )}
                      {c.employee_signed_at && (
                        <div className="pt-1 flex flex-wrap items-center gap-3">
                          <div className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Đã ký xác thực điện tử:{" "}
                            {new Date(c.employee_signed_at).toLocaleString("vi-VN")}
                            {c.signature_hash && (
                              <span className="ml-1 font-mono text-[10px] bg-emerald-100 text-emerald-900 px-1.5 py-0.5 rounded">
                                SHA-256: {String(c.signature_hash).slice(0, 14)}...
                              </span>
                            )}
                          </div>
                          {c.signature_data_url && (
                            <img
                              src={c.signature_data_url}
                              alt="Chữ ký người lao động"
                              className="h-9 bg-white border border-slate-200 rounded px-2 object-contain"
                            />
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => setPreviewContract(c)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg cursor-pointer transition"
                      >
                        <Eye className="w-3.5 h-3.5" /> Xem trên Web (A4)
                      </button>

                      <button
                        onClick={async () => {
                          try {
                            const res = await apiFetch<any>("/api/contract-audit", {
                              method: "POST",
                              body: JSON.stringify({
                                employee_id: emp.id,
                                contract_type: c.contract_type,
                                position_id: c.position_id,
                                salary: Number(c.salary),
                                base_salary_reference: Number(c.base_salary_reference || c.salary),
                                valid_from: c.valid_from,
                                valid_to: c.valid_to || null,
                                is_foreign_or_elderly_exception: Boolean(c.is_foreign_or_elderly_exception),
                                reason: c.reason || "Kiểm tra hợp đồng",
                              }),
                            });
                            setAuditPreview(res);
                          } catch (e: unknown) {
                            showToast(e instanceof Error ? e.message : "Lỗi kiểm tra luật");
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-100 hover:bg-amber-200 text-amber-900 px-3 py-2 rounded-lg cursor-pointer transition"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" /> Kiểm tra Luật
                      </button>

                      {[
                        { includeSignatures: true, label: "Xuất .docx (Có chữ ký)", cls: "bg-slate-900 hover:bg-slate-800 text-white" },
                        { includeSignatures: false, label: "Xuất .docx (Không chữ ký)", cls: "bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300" },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          onClick={async () => {
                            try {
                              const salaryStr = c.salary != null ? formatVND(c.salary) : emp.current_salary_display;
                              await exportContractDocx({
                                contract_code: c.contract_code,
                                employee_code: emp.employee_code,
                                full_name: emp.full_name,
                                national_id: c.unmasked_national_id || emp.unmasked_national_id || emp.national_id || emp.national_id_display,
                                position_title: c.position_title,
                                contract_type_label: String(c.contract_code || "").startsWith("PL-")
                                  ? `Phụ lục điều chỉnh (${CONTRACT_TYPE_LABEL[c.contract_type] || c.contract_type})`
                                  : CONTRACT_TYPE_LABEL[c.contract_type] || c.contract_type,
                                salary_formatted: salaryStr,
                                valid_from: c.valid_from,
                                valid_to: c.valid_to || "Không xác định thời hạn",
                                reason: c.reason || "",
                                signed_at: c.employee_signed_at || null,
                                signature_data_url: c.signature_data_url || null,
                                signature_hash: c.signature_hash || null,
                                signer_ip: c.signer_ip || null,
                                include_signatures: opt.includeSignatures,
                              });
                              showToast(
                                opt.includeSignatures
                                  ? "Đã xuất hợp đồng Word (.docx) bản có chữ ký & con dấu!"
                                  : "Đã xuất hợp đồng Word (.docx) bản không chữ ký!"
                              );
                            } catch (e: unknown) {
                              showToast(e instanceof Error ? e.message : "Lỗi xuất file Word (.docx)");
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg cursor-pointer transition ${opt.cls}`}
                        >
                          <FileDown className="w-3.5 h-3.5" /> {opt.label}
                        </button>
                      ))}

                      {!c.employee_signed_at && c.status === "active" && user.employee_id === emp.id && (
                        <button
                          onClick={() => setSigningContract(c)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg cursor-pointer transition"
                        >
                          <PenTool className="w-3.5 h-3.5" /> Ký Hợp đồng Điện tử
                        </button>
                      )}
                      {!c.employee_signed_at &&
                        (c.status === "active" || c.status === "pending_review" || c.status === "pending_approval") &&
                        (user.employee_id === emp.id || user.role === "hr_admin" || user.role === "director") && (
                          <button
                            onClick={() => {
                              setDeclineSignTarget(c);
                              setDeclineSignReason("");
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-3 py-2 rounded-lg cursor-pointer transition"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Từ chối ký
                          </button>
                        )}
                      {!c.employee_signed_at && c.status === "active" && user.employee_id !== emp.id && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-500 border border-slate-200">
                          <PenTool className="w-3 h-3" /> Chờ nhân viên ký
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Hiển thị hợp đồng trực tiếp ngay trên web (mọi tài khoản xem hồ sơ đều thấy) */}
          {empDetail.contracts.length > 0 && (() => {
            const activeInline =
              empDetail.contracts.find((x: any) => x.id === inlineContractId) ||
              empDetail.contracts.find((x: any) => x.status === "active") ||
              empDetail.contracts[0];
            if (!activeInline) return null;
            const salaryStr = activeInline.salary != null ? formatVND(activeInline.salary) : emp.current_salary_display;
            const inlineData: A4ContractPreviewData = {
              contract_code: activeInline.contract_code,
              contract_type_label: String(activeInline.contract_code || "").startsWith("PL-")
                ? `Phụ lục điều chỉnh (${CONTRACT_TYPE_LABEL[activeInline.contract_type] || activeInline.contract_type})`
                : CONTRACT_TYPE_LABEL[activeInline.contract_type] || activeInline.contract_type,
              employee_code: emp.employee_code,
              full_name: emp.full_name,
              national_id: activeInline.unmasked_national_id || emp.unmasked_national_id || emp.national_id || emp.national_id_display,
              department_name: emp.department_name || "GTS Việt Nam",
              position_title: activeInline.position_title,
              salary_formatted: salaryStr,
              valid_from: activeInline.valid_from,
              valid_to: activeInline.valid_to || "Không xác định thời hạn",
              reason: activeInline.reason || "",
              signed_at: activeInline.employee_signed_at || null,
              signature_data_url: activeInline.signature_data_url || null,
              signature_hash: activeInline.signature_hash || null,
              signer_ip: activeInline.signer_ip || null,
              sign_declined_at: activeInline.sign_declined_at || null,
              sign_decline_reason: activeInline.sign_decline_reason || null,
              sign_declined_by_name: activeInline.sign_declined_by_name || null,
            };
            const canSignInline =
              !activeInline.employee_signed_at && activeInline.status === "active" && user.employee_id === emp.id;
            const canDeclineInline =
              !activeInline.employee_signed_at &&
              (activeInline.status === "active" || activeInline.status === "pending_review" || activeInline.status === "pending_approval") &&
              (user.employee_id === emp.id || user.role === "hr_admin" || user.role === "director");

            return (
              <div className="bg-slate-50/90 rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide flex items-center gap-2">
                      <Eye className="w-4 h-4 text-blue-600" /> Hợp đồng Hiển thị Trực tiếp trên Web ({activeInline.contract_code})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Có sẵn con dấu &amp; chữ ký Giám đốc GTS Việt Nam; chữ ký điện tử của nhân viên hiển thị cho tất cả tài khoản xem hồ sơ.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {empDetail.contracts.length > 1 && (
                      <select
                        value={activeInline.id}
                        onChange={(e) => {
                          setInlineContractId(e.target.value);
                          setShowInlineContract(true);
                        }}
                        className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        {empDetail.contracts.map((c: any) => (
                          <option key={c.id} value={c.id}>
                            {c.contract_code} ({STATUS_LABELS[c.status] || c.status})
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowInlineContract((v) => !v)}
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer transition ${
                        showInlineContract
                          ? "bg-slate-200 hover:bg-slate-300 text-slate-800"
                          : "bg-blue-600 hover:bg-blue-700 text-white"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" /> {showInlineContract ? "Thu gọn" : "Mở xem hợp đồng"}
                    </button>
                  </div>
                </div>
                {showInlineContract && (
                  <ContractDocumentSheet
                    data={inlineData}
                    embedded
                    canSign={canSignInline}
                    onSignClick={() => setSigningContract(activeInline)}
                    canDecline={canDeclineInline}
                    onDeclineClick={() => {
                      setDeclineSignTarget(activeInline);
                      setDeclineSignReason("");
                    }}
                  />
                )}
              </div>
            );
          })()}

          {/* BƯỚC 7: PHIẾU ĐÁNH GIÁ KẾT THÚC THỬ VIỆC (ĐIỀU 27 BLLĐ 2019) */}
          {emp.current_status === "probation" && (user.role === "hr_admin" || user.role === "dept_manager") && (
            <div className="bg-amber-50/70 rounded-2xl border border-amber-300 shadow-sm p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-amber-950 text-sm uppercase tracking-wide flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-amber-700" /> Đánh giá Kết thúc Thử việc & Thông báo Kết quả (Điều 27 BLLĐ 2019)
                  </h3>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Khoản 1 Điều 27: Đạt yêu cầu → Trình giao kết HĐLĐ chính thức • Khoản 2 Điều 27: Không đạt → Chấm dứt thử việc 0 ngày báo trước, mở bàn giao tài sản
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-white p-4 rounded-xl border border-amber-200">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Kết luận đánh giá thử việc *</label>
                  <select
                    value={probEvalForm.result}
                    onChange={(e) => setProbEvalForm({ ...probEvalForm, result: e.target.value as "pass" | "fail" })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 font-semibold"
                  >
                    <option value="pass">✅ Đạt yêu cầu — Chuyển ký Hợp đồng chính thức (Điều 27 K1)</option>
                    <option value="fail">❌ Không đạt yêu cầu — Chấm dứt thử việc 0 ngày báo trước (Điều 27 K2)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Điểm đánh giá (thang 100)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={probEvalForm.evaluation_score}
                    onChange={(e) => setProbEvalForm({ ...probEvalForm, evaluation_score: Number(e.target.value) })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {probEvalForm.result === "pass" ? "Ngày hiệu lực HĐ chính thức" : "Ngày chấm dứt thử việc"}
                  </label>
                  <input
                    type="date"
                    value={probEvalForm.effective_date}
                    onChange={(e) => setProbEvalForm({ ...probEvalForm, effective_date: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>

                {probEvalForm.result === "pass" && (
                  <>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Loại HĐ chính thức</label>
                      <select
                        value={probEvalForm.official_contract_type}
                        onChange={(e) => setProbEvalForm({ ...probEvalForm, official_contract_type: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      >
                        <option value="fixed_term">HĐ Xác định thời hạn</option>
                        <option value="indefinite">HĐ Không xác định thời hạn</option>
                      </select>
                    </div>
                    {probEvalForm.official_contract_type === "fixed_term" && (
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Thời hạn HĐ (≤36 tháng)</label>
                        <select
                          value={probEvalForm.official_duration_months}
                          onChange={(e) => setProbEvalForm({ ...probEvalForm, official_duration_months: Number(e.target.value) })}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2"
                        >
                          <option value={12}>12 tháng (1 năm)</option>
                          <option value={24}>24 tháng (2 năm)</option>
                          <option value={36}>36 tháng (Tối đa Điều 20)</option>
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Mức lương chính thức (VNĐ)</label>
                      <MoneyInput
                        value={user.role === "hr_admin" ? approvedSalary : probEvalForm.official_salary}
                        onChange={(val) => setProbEvalForm({ ...probEvalForm, official_salary: val })}
                        readOnly={user.role === "hr_admin"}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Cấp bậc chính thức</label>
                      <input
                        value={probEvalForm.new_level_name}
                        onChange={(e) => setProbEvalForm({ ...probEvalForm, new_level_name: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                        placeholder="Junior / Middle / Senior"
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="block font-semibold text-slate-700 mb-1">Nhận xét chuyên môn & Kết luận đánh giá *</label>
                  <input
                    value={probEvalForm.evaluation_note}
                    onChange={(e) => setProbEvalForm({ ...probEvalForm, evaluation_note: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                    placeholder={
                      probEvalForm.result === "pass"
                        ? "VD: Hoàn thành tốt tiến độ dự án, đáp ứng tiêu chuẩn kỹ thuật, đề nghị ký HĐ chính thức 12 tháng"
                        : "VD: Chưa đáp ứng yêu cầu chuyên môn vị trí cam kết, thống nhất dừng thử việc theo Điều 27 K2"
                    }
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={async () => {
                    try {
                      const res = await apiFetch<any>("/api/contracts/probation-evaluate", {
                        method: "POST",
                        body: JSON.stringify({
                          ...probEvalForm,
                          employee_id: emp.id,
                          official_salary: user.role === "hr_admin" ? approvedSalary : probEvalForm.official_salary,
                        }),
                      });
                      setProbEvalPreview(res);
                      showToast(res.message);
                      await onRefreshAll();
                      await onRefreshEmployee(emp.id, asOfDate);
                      if (res.outcome === "fail") {
                        setSubTab("offboarding");
                      }
                    } catch (e: unknown) {
                      showToast(e instanceof Error ? e.message : "Lỗi gửi phiếu đánh giá thử việc");
                    }
                  }}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer transition ${
                    probEvalForm.result === "pass" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {probEvalForm.result === "pass"
                    ? "Xác nhận ĐẠT Thử việc & Trình ký HĐ Chính thức"
                    : "Xác nhận KHÔNG ĐẠT & Mở Bàn giao Nghỉ việc (Điều 27 K2)"}
                </button>
              </div>

              {probEvalPreview && (
                <div className="p-3.5 rounded-xl bg-white border border-amber-300 text-xs space-y-1.5">
                  <div className="font-bold text-slate-900">{probEvalPreview.message}</div>
                  {probEvalPreview.required_approver_role && (
                    <div className="text-blue-700 font-semibold">
                      Cấp phê duyệt quyết định: {ROLE_LABELS[probEvalPreview.required_approver_role] || probEvalPreview.required_approver_role}
                    </div>
                  )}
                  {probEvalPreview.citation && (
                    <div className="text-slate-600 italic">
                      Căn cứ: {probEvalPreview.citation.article} ({probEvalPreview.citation.document_name} — {probEvalPreview.citation.document_number}): “
                      {probEvalPreview.citation.summary_quote}”
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {user.role === "hr_admin" && emp.current_status !== "resigned" && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">Soạn Hợp đồng mới / Gia hạn</h3>
                  <p className="text-xs text-slate-500">Kiểm tra tự động Điều 20, 25, 26 BLLĐ 2019 theo trường Trình độ yêu cầu</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs items-start">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Loại hợp đồng</label>
                  <select
                    value={contractForm.contract_type}
                    onChange={(e) => setContractForm({ ...contractForm, contract_type: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  >
                    <option value="probation">Hợp đồng Thử việc</option>
                    <option value="fixed_term">Xác định thời hạn</option>
                    <option value="indefinite">Không xác định thời hạn</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Vị trí (Trình độ yêu cầu)</label>
                  <select
                    value={contractForm.position_id}
                    onChange={(e) => setContractForm({ ...contractForm, position_id: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  >
                    {meta.positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} — {EDU_TIER_LABEL[p.required_education_level] || p.required_education_level}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Mức lương hợp đồng (VNĐ)</label>
                  <MoneyInput
                    value={approvedSalary}
                    onChange={(val) => setContractForm({ ...contractForm, salary: val })}
                    readOnly
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Lương chính thức tham chiếu (Điều 26)</label>
                  <MoneyInput
                    value={approvedBaseSalary}
                    onChange={(val) => setContractForm({ ...contractForm, base_salary_reference: val })}
                    readOnly
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ngày bắt đầu</label>
                  <input
                    type="date"
                    value={contractForm.valid_from}
                    onChange={(e) => setContractForm({ ...contractForm, valid_from: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ngày hết hạn (trống nếu VTH)</label>
                  <input
                    type="date"
                    value={contractForm.valid_to}
                    onChange={(e) => setContractForm({ ...contractForm, valid_to: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Lý do ký / gia hạn (Bắt buộc) *</label>
                  <input
                    value={contractForm.reason}
                    onChange={(e) => setContractForm({ ...contractForm, reason: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                    placeholder="VD: Đạt đánh giá thử việc, chuyển HĐ 1 năm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Thời hạn xác nhận (Nhân sự &amp; Trưởng phòng)</label>
                  <select
                    value={contractForm.confirmation_hours}
                    onChange={(e) => setContractForm({ ...contractForm, confirmation_hours: Number(e.target.value) })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                  >
                    <option value={24}>24 giờ (1 ngày)</option>
                    <option value={48}>48 giờ (2 ngày — Mặc định)</option>
                    <option value={72}>72 giờ (3 ngày)</option>
                    <option value={120}>120 giờ (5 ngày)</option>
                    <option value={168}>168 giờ (7 ngày)</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-between flex-wrap gap-2 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                    <input
                      type="checkbox"
                      checked={contractForm.is_foreign_or_elderly_exception}
                      onChange={(e) => setContractForm({ ...contractForm, is_foreign_or_elderly_exception: e.target.checked })}
                    />
                    Ngoại lệ Điều 20 (Cao tuổi / Nước ngoài)
                  </label>
                  <span className="text-[11px] text-blue-700 font-medium">
                    Luồng duyệt: Gửi Nhân sự &amp; Trưởng phòng xác nhận lương/thông tin → Tự động trình Ban Giám đốc → Nhân sự nhận lại HĐ để ký
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  onClick={async () => {
                    try {
                      const res = await apiFetch<any>("/api/contract-audit", {
                        method: "POST",
                        body: JSON.stringify({ ...contractForm, employee_id: emp.id, salary: approvedSalary, base_salary_reference: approvedBaseSalary, valid_to: contractForm.valid_to || null }),
                      });
                      setAuditPreview(res);
                    } catch (e: unknown) {
                      showToast(e instanceof Error ? e.message : "Lỗi kiểm tra luật");
                    }
                  }}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-4 py-2 rounded-xl text-xs cursor-pointer transition"
                >
                  Kiểm tra Pháp lý & Xem So sánh Hợp đồng
                </button>
                <button
                  onClick={async () => {
                    try {
                      const res = await apiFetch<any>("/api/contracts", {
                        method: "POST",
                        body: JSON.stringify({ ...contractForm, employee_id: emp.id, salary: approvedSalary, base_salary_reference: approvedBaseSalary, valid_to: contractForm.valid_to || null }),
                      });
                      showToast(`Đã gửi trình duyệt hợp đồng tới ${ROLE_LABELS[res.required_approver_role] || res.required_approver_role}!`);
                      await onRefreshAll();
                      await onRefreshEmployee(emp.id, asOfDate);
                    } catch (e: unknown) {
                      showToast(e instanceof Error ? e.message : "Không thể trình duyệt");
                    }
                  }}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-xl text-xs cursor-pointer transition"
                >
                  Trình duyệt Hợp đồng
                </button>
              </div>

              {auditPreview && (
                <div
                  className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                    auditPreview.audit.is_compliant ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"
                  }`}
                >
                  <div className="font-bold text-sm flex items-center justify-between flex-wrap gap-2">
                    {auditPreview.audit.is_compliant ? (
                      <span className="text-emerald-800">✅ Tuân thủ các quy tắc kiểm tra Điều 20, 25, 26 BLLĐ 2019</span>
                    ) : (
                      <span className="text-red-800">
                        ❌ Phát hiện {auditPreview.audit.violations.length} vi phạm quy tắc BLLĐ 2019
                      </span>
                    )}
                    {!auditPreview.audit.is_compliant && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-red-600 text-white">
                        Vi phạm {auditPreview.audit.violations.length} quy tắc
                        {auditPreview.audit.warnings?.length ? ` • ${auditPreview.audit.warnings.length} lưu ý` : ""}
                      </span>
                    )}
                  </div>
                  {auditPreview.audit.violations.map((v: any, i: number) => (
                    <div key={i} className="p-2.5 bg-white/90 rounded-lg border border-red-200 text-red-800">
                      <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-800 mr-1.5">
                        Quy tắc #{i + 1}
                      </span>
                      <b>{v.article}:</b> {v.message}
                    </div>
                  ))}
                  {auditPreview.audit.warnings.map((w: any, i: number) => (
                    <div key={i} className="p-2.5 bg-amber-50 rounded-lg border border-amber-200 text-amber-800">
                      <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 mr-1.5">
                        Lưu ý #{i + 1}
                      </span>
                      <b>{w.article}:</b> {w.message}
                    </div>
                  ))}
                  {auditPreview.diff.has_previous && (
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="font-bold text-slate-700 mb-1.5">
                        Đối chiếu thay đổi so với hợp đồng trước (Biến động lương: {auditPreview.diff.salary_increase_pct}%)
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-semibold text-slate-500 border-b pb-1 mb-1">
                        <span>Trường thay đổi</span><span>Bản cũ</span><span>Bản mới</span>
                      </div>
                      {auditPreview.diff.changes.map((ch: any, idx: number) => (
                        <div key={idx} className="grid grid-cols-3 gap-2 py-0.5 text-slate-700">
                          <span className="font-medium">{ch.label}</span>
                          <span className="text-red-600 line-through">{formatDiffValue(ch.field, ch.old_value)}</span>
                          <span className="text-emerald-700 font-semibold">{formatDiffValue(ch.field, ch.new_value)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="text-slate-700">
                    <b>Giải thích AI:</b> {auditPreview.ai_explanation}
                  </div>
                  {(auditPreview.audit.applied_citations || []).length > 0 && (
                    <div className="bg-white rounded-xl border border-blue-200 p-3 space-y-2">
                      <div className="font-bold text-blue-900 text-xs uppercase">Căn cứ Pháp lý & Trích dẫn Văn bản Gốc</div>
                      {auditPreview.audit.applied_citations.map((cit: any) => (
                        <div key={cit.rule_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">{cit.article} ({cit.document_name} — Số {cit.document_number})</span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                              {cit.verification_status}
                            </span>
                          </div>
                          <div className="text-slate-600 italic">“{cit.summary_quote}”</div>
                          <div className="flex items-center justify-between text-[11px] text-slate-400">
                            <span>Ban hành: {cit.issued_date} • Hiệu lực: {cit.effective_date}</span>
                            {cit.source_url && (
                              <a href={cit.source_url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-semibold">
                                Tra cứu Cổng VBPL Quốc gia ↗
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="text-[11px] italic text-slate-500">{auditPreview.audit.review_note}</div>
                </div>
              )}
            </div>
          )}

          {user.role !== "hr_admin" && auditPreview && (
            <div
              className={`p-4 rounded-2xl border text-xs space-y-2.5 ${
                auditPreview.audit.is_compliant ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"
              }`}
            >
              <div className="font-bold text-sm">
                {auditPreview.audit.is_compliant
                  ? "✅ Kết quả Kiểm tra Luật: Hợp đồng tuân thủ Điều 20, 25, 26 BLLĐ 2019"
                  : "❌ Kết quả Kiểm tra Luật: Phát hiện vi phạm quy tắc BLLĐ 2019"}
              </div>
              {auditPreview.audit.violations.map((v: any, i: number) => (
                <div key={i} className="p-2 bg-white/80 rounded-lg border border-red-200 text-red-800">
                  <b>{v.article}:</b> {v.message}
                </div>
              ))}
              <div className="text-slate-700">
                <b>Giải thích AI:</b> {auditPreview.ai_explanation}
              </div>
              {(auditPreview.audit.applied_citations || []).length > 0 && (
                <div className="bg-white rounded-xl border border-blue-200 p-3 space-y-2">
                  <div className="font-bold text-blue-900 text-xs uppercase">Căn cứ Pháp lý & Trích dẫn Văn bản Gốc</div>
                  {auditPreview.audit.applied_citations.map((cit: any) => (
                    <div key={cit.rule_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{cit.article} ({cit.document_name} — Số {cit.document_number})</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                          {cit.verification_status}
                        </span>
                      </div>
                      <div className="text-slate-600 italic">“{cit.summary_quote}”</div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Ban hành: {cit.issued_date} • Hiệu lực: {cit.effective_date}</span>
                        {cit.source_url && (
                          <a href={cit.source_url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-semibold">
                            Tra cứu Cổng VBPL Quốc gia ↗
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="text-[11px] italic text-slate-500">{auditPreview.audit.review_note}</div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: CAREER TIMELINE & TIME TRAVEL */}
      {subTab === "timeline" && (
        <div className="space-y-5">
          {/* Time Travel Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-teal-600" /> Tra cứu Lịch sử Nhân sự theo Ngày
                </h3>
                <p className="text-xs text-slate-500">Chọn một ngày bất kỳ trong quá khứ để xem chính xác phòng ban, vị trí & hợp đồng tại ngày đó</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={asOfDate}
                  onChange={(e) => {
                    onChangeAsOf(e.target.value);
                    onRefreshEmployee(emp.id, e.target.value);
                  }}
                  className="border border-slate-300 rounded-xl px-3 py-1.5 text-sm font-medium"
                />
                {asOfDate && (
                  <button
                    onClick={() => {
                      onChangeAsOf("");
                      onRefreshEmployee(emp.id, "");
                    }}
                    className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                  >
                    Xóa lọc
                  </button>
                )}
              </div>
            </div>

            {timelineData.snapshot && (
              <div className="p-4 rounded-xl bg-teal-50 border border-teal-200 text-sm">
                <div className="text-xs font-bold text-teal-700 uppercase mb-1">
                  Trạng thái tại ngày {timelineData.snapshot.as_of}
                </div>
                {timelineData.snapshot.movement ? (
                  <div className="text-teal-950">
                    <b>{timelineData.snapshot.movement.department_name}</b> • {timelineData.snapshot.movement.position_title} (
                    <b>{timelineData.snapshot.movement.level_name}</b>)
                    {timelineData.snapshot.contract && (
                      <span className="ml-2 text-xs bg-white px-2.5 py-0.5 rounded border border-teal-200 inline-flex items-center gap-1.5">
                        <span>
                          HĐ: <b>{timelineData.snapshot.contract.contract_code}</b> (
                          {CONTRACT_TYPE_LABELS[timelineData.snapshot.contract.contract_type] || timelineData.snapshot.contract.contract_type})
                        </span>
                        <span>•</span>
                        <span>
                          Lương tại mốc này:{" "}
                          <b>{isSalaryMasked ? emp.current_salary_display : formatVND(timelineData.snapshot.contract.salary)}</b>
                        </span>
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-slate-600 italic">{timelineData.snapshot.status_message}</div>
                )}
              </div>
            )}

            {/* Vertical Timeline — Luôn hiển thị toàn bộ danh sách quá trình công tác */}
            <div className="pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Toàn bộ Lịch sử Quá trình công tác ({timelineData.timeline.length} mốc)
                </h4>
              </div>
              {timelineData.timeline.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500 text-center">
                  Chưa có dữ liệu quá trình công tác cho nhân sự này.
                </div>
              ) : (
                <div className="relative border-l-2 border-blue-200 ml-3 space-y-5 pl-6">
                {timelineData.timeline.map((m: any, idx: number) => {
                  const milestoneNum = timelineData.timeline.length - idx;
                  const deptChanged = m.prev_department_name && m.prev_department_name !== m.department_name;
                  const posChanged = m.prev_position_title && m.prev_position_title !== m.position_title;
                  const levelChanged = m.prev_level_name && m.prev_level_name !== m.level_name;
                  return (
                  <div key={m.id} className="relative">
                    <span className="absolute -left-[31px] top-1 w-3.5 h-3.5 rounded-full bg-blue-600 ring-4 ring-blue-100" />
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                            Mốc {milestoneNum}
                          </span>
                          {(empDetail.periods.length > 1 || m.period_number > 1) && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                              Đợt làm việc {m.period_number}
                            </span>
                          )}
                          <span className="font-bold text-sm text-slate-900">
                            {MOVEMENT_TYPE_LABELS[m.movement_type] || m.movement_type}
                          </span>
                          {deptChanged && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              Chuyển phòng ban
                            </span>
                          )}
                          {posChanged && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Đổi vị trí
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-mono text-slate-500">
                          {m.valid_from} → {m.valid_to || "Hiện tại"}
                        </span>
                      </div>

                      {(deptChanged || posChanged || levelChanged) && (
                        <div className="text-xs bg-white border border-slate-200/80 rounded-lg px-3 py-2 space-y-1">
                          {deptChanged && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-slate-400 font-medium">Phòng ban:</span>
                              <span className="text-slate-600 line-through">{m.prev_department_name}</span>
                              <span className="text-blue-600 font-bold">→</span>
                              <span className="font-bold text-slate-900">{m.department_name}</span>
                            </div>
                          )}
                          {(posChanged || levelChanged) && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-slate-400 font-medium">Vị trí / Cấp bậc:</span>
                              <span className="text-slate-600 line-through">
                                {m.prev_position_title} ({m.prev_level_name})
                              </span>
                              <span className="text-blue-600 font-bold">→</span>
                              <span className="font-bold text-slate-900">
                                {m.position_title} ({m.level_name})
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="text-xs text-slate-700 flex items-center gap-1.5 flex-wrap">
                        <Briefcase className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <b>{m.department_name}</b> • {m.position_title} ({m.level_name})
                        {m.salary != null && !isSalaryMasked && (
                          <span className="text-slate-500">• Lương: <b className="text-slate-800">{formatVND(m.salary)}</b></span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        Lý do: <i>{m.reason}</i> • Ghi nhận: {new Date(m.recorded_at).toLocaleString("vi-VN")}
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
              )}
            </div>
          </div>

          {user.role === "hr_admin" && emp.current_status !== "resigned" && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">Đề xuất Điều chuyển / Bổ nhiệm / Sửa hồi tố</h3>
                {timelineData.timeline.length === 0 && (
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">
                    Cần có lịch sử làm việc trước khi điều chuyển
                  </span>
                )}
              </div>

              {/* Banner Từ -> Sang */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center gap-2">
                <span className="text-slate-500 font-semibold">Từ hiện tại:</span>
                <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-800">
                  {emp.department_name} • {emp.position_title} ({emp.level_name})
                </span>
                <span className="text-blue-600 font-extrabold">→</span>
                <span className="text-slate-500 font-semibold">Sang mới:</span>
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 font-bold text-blue-900">
                  {meta.departments.find((d) => d.id === movForm.department_id)?.name || "—"} •{" "}
                  {meta.positions.find((p) => p.id === movForm.position_id)?.title || "—"} ({movForm.level_name || "—"})
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs items-start">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Hình thức biến động</label>
                  <select
                    value={movForm.movement_type}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      let nextDept = movForm.department_id;
                      let nextPos = movForm.position_id;
                      if (nextType === "transfer" && nextDept === emp.department_id) {
                        const otherDept = meta.departments.find((d) => d.id !== emp.department_id);
                        if (otherDept) {
                          nextDept = otherDept.id;
                          nextPos = getPositionsByDept(otherDept.id)[0]?.id || nextPos;
                        }
                      }
                      setMovForm({ ...movForm, movement_type: nextType, department_id: nextDept, position_id: nextPos });
                    }}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                  >
                    <option value="probation_to_official">Chuyển chính thức</option>
                    <option value="transfer">Điều chuyển phòng ban</option>
                    <option value="promotion">Bổ nhiệm / Thăng cấp</option>
                    <option value="retroactive_fix">Điều chỉnh hồi tố (Ban Giám đốc duyệt)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Sang phòng ban</label>
                  <select
                    value={movForm.department_id}
                    onChange={(e) => {
                      const newDeptId = e.target.value;
                      const deptPos = getPositionsByDept(newDeptId);
                      setMovForm({
                        ...movForm,
                        department_id: newDeptId,
                        position_id: deptPos[0]?.id || "",
                      });
                    }}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                    title="Chọn phòng ban mới"
                  >
                    {meta.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}{d.id === emp.department_id ? " (Hiện tại)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Sang công việc / vị trí (theo phòng ban)</label>
                  <select
                    value={movForm.position_id}
                    onChange={(e) => setMovForm({ ...movForm, position_id: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                    title="Chọn công việc / vị trí theo phòng ban đã chọn"
                  >
                    {getPositionsByDept(movForm.department_id).map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Cấp bậc mới</label>
                  <select
                    value={movForm.level_name}
                    onChange={(e) => setMovForm({ ...movForm, level_name: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                  >
                    {["Intern", "Fresher", "Junior", "Middle", "Senior", "Lead", "Manager", "Director", "C-Level"].map((lv) => (
                      <option key={lv} value={lv}>{lv}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block font-semibold text-slate-600 whitespace-nowrap">Mức lương mới (VNĐ)</label>
                    <button
                      type="button"
                      disabled={loadingSalary || !movForm.position_id}
                      onClick={async () => {
                        try {
                          setLoadingSalary(true);
                          const q = new URLSearchParams({
                            position_id: movForm.position_id,
                            level_name: movForm.level_name || "Middle",
                            employee_id: emp.id,
                          });
                          const res = await apiFetch<any>(`/api/movements/salary-suggestion?${q.toString()}`);
                          setSalarySuggestion(res);
                        } catch (e: unknown) {
                          showToast(e instanceof Error ? e.message : "Không thể tính đề xuất lương");
                        } finally {
                          setLoadingSalary(false);
                        }
                      }}
                      title="Gợi ý lương theo Vị trí & Thâm niên (+4%/năm)"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      {loadingSalary ? "Đang tính..." : "Gợi ý lương"}
                    </button>
                  </div>
                  <MoneyInput
                    placeholder="Mức lương mới"
                    value={approvedSalary}
                    onChange={(val) => setMovForm({ ...movForm, salary: val })}
                    readOnly
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ngày hiệu lực</label>
                  <input
                    type="date"
                    value={movForm.valid_from}
                    onChange={(e) => setMovForm({ ...movForm, valid_from: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>

                {salarySuggestion && (
                  <div className="sm:col-span-2 lg:col-span-3 p-3 rounded-xl bg-blue-50/80 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="font-bold text-blue-950 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                        Đề xuất lương chuẩn: <span className="text-emerald-700">{formatVND(salarySuggestion.recommended_salary)}</span>
                        <span className="text-[11px] font-normal text-slate-600">
                          (Khung: {formatVND(salarySuggestion.min_salary)} – {formatVND(salarySuggestion.max_salary)})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">{salarySuggestion.explanation}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSalarySuggestion(null)}
                        className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Đóng
                      </button>
                    </div>
                  </div>
                )}
                <input
                  className="sm:col-span-2 border border-slate-300 rounded-lg px-3 py-2"
                  placeholder="Lý do điều chuyển / sửa hồi tố (bắt buộc) *"
                  value={movForm.reason}
                  onChange={(e) => setMovForm({ ...movForm, reason: e.target.value })}
                />
                <button
                  onClick={async () => {
                    try {
                      const res = await apiFetch<any>("/api/movements", {
                        method: "POST",
                        body: JSON.stringify({
                          ...movForm,
                          employee_id: emp.id,
                          salary: approvedSalary,
                          is_retroactive: movForm.movement_type === "retroactive_fix",
                        }),
                      });
                      showToast(`Đã gửi đề xuất biến động tới ${ROLE_LABELS[res.required_approver_role] || res.required_approver_role}!`);
                      await onRefreshAll();
                    } catch (e: unknown) {
                      showToast(e instanceof Error ? e.message : "Lỗi gửi đề xuất");
                    }
                  }}
                  className="bg-teal-600 hover:bg-teal-700 text-white font-semibold px-4 py-2 rounded-lg cursor-pointer transition"
                >
                  Gửi phê duyệt biến động
                </button>
              </div>
            </div>
          )}

          {/* Trưởng phòng đề xuất lương; Giám đốc duyệt; HR xem kết quả. */}
          {user.role === "dept_manager" && emp.current_status !== "resigned" && user.employee_id !== emp.id && (
            <div className="bg-indigo-50/60 rounded-2xl border border-indigo-200 shadow-sm p-5 space-y-4">
              <div>
                <h3 className="font-bold text-indigo-950 text-sm uppercase tracking-wide flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-indigo-600" /> Trưởng phòng Đề xuất Điều chỉnh Lương (TP → Giám đốc)
                </h3>
                <p className="text-xs text-indigo-800 mt-0.5">
                  Bước 1: Trưởng phòng đề xuất mức lương mới → Bước 2: Ban Giám đốc phê duyệt và phát hành Phụ lục. HR xem mức lương đã duyệt.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs bg-white p-4 rounded-xl border border-indigo-100 items-start">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block font-semibold text-slate-700">Mức lương đề xuất mới (VNĐ) *</label>
                    <button
                      type="button"
                      disabled={loadingSalary}
                      onClick={async () => {
                        try {
                          setLoadingSalary(true);
                          const q = new URLSearchParams({
                            position_id: emp.position_id,
                            level_name: salaryPropForm.new_level_name || emp.level_name || "Middle",
                            employee_id: emp.id,
                          });
                          const res = await apiFetch<any>(`/api/movements/salary-suggestion?${q.toString()}`);
                          setSalaryPropForm({ ...salaryPropForm, proposed_salary: res.recommended_salary });
                          showToast(`Gợi ý lương chuẩn: ${formatVND(res.recommended_salary)} (${res.explanation})`);
                        } catch (e: unknown) {
                          showToast(e instanceof Error ? e.message : "Không thể tính đề xuất lương");
                        } finally {
                          setLoadingSalary(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" /> Gợi ý AI
                    </button>
                  </div>
                  <MoneyInput
                    value={salaryPropForm.proposed_salary}
                    onChange={(val) => setSalaryPropForm({ ...salaryPropForm, proposed_salary: val })}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cấp bậc (nếu điều chỉnh)</label>
                  <select
                    value={salaryPropForm.new_level_name}
                    onChange={(e) => setSalaryPropForm({ ...salaryPropForm, new_level_name: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                  >
                    {["Intern", "Fresher", "Junior", "Middle", "Senior", "Lead", "Manager", "Director"].map((lv) => (
                      <option key={lv} value={lv}>{lv}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngày hiệu lực *</label>
                  <input
                    type="date"
                    value={salaryPropForm.effective_date}
                    onChange={(e) => setSalaryPropForm({ ...salaryPropForm, effective_date: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Lý do &amp; cơ sở đề xuất tăng lương *</label>
                  <input
                    value={salaryPropForm.reason}
                    onChange={(e) => setSalaryPropForm({ ...salaryPropForm, reason: e.target.value })}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2"
                    placeholder="VD: Hoàn thành vượt KPI quý, đảm nhận thêm đầu mục kỹ thuật trọng yếu..."
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!salaryPropForm.reason.trim()) {
                        showToast("Vui lòng nhập lý do đề xuất điều chỉnh lương.");
                        return;
                      }
                      try {
                        const res = await apiFetch<any>("/api/movements/salary-proposal", {
                          method: "POST",
                          body: JSON.stringify({
                            employee_id: emp.id,
                            proposed_salary: salaryPropForm.proposed_salary,
                            effective_date: salaryPropForm.effective_date,
                            new_level_name: salaryPropForm.new_level_name,
                            reason: salaryPropForm.reason,
                          }),
                        });
                        showToast(res.message || "Đã gửi đề xuất lương lên Ban Giám đốc!");
                        setSalaryPropForm({ ...salaryPropForm, reason: "" });
                        await onRefreshAll();
                      } catch (e: unknown) {
                        showToast(e instanceof Error ? e.message : "Không thể gửi đề xuất lương");
                      }
                    }}
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-lg cursor-pointer transition"
                  >
                    Gửi đề xuất lên Giám đốc
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: OFFBOARDING, NDA & REHIRE */}
      {subTab === "offboarding" && (
        <div className="space-y-5">
          {empDetail.ndas.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
              <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide mb-3 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-purple-600" /> Theo dõi Cam kết Bảo mật (NDA)
              </h3>
              <div className="space-y-2">
                {empDetail.ndas.map((n: any) => (
                  <div key={n.id} className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-xs flex justify-between items-center">
                    <span>Hiệu lực NDA: <b>{n.start_date}</b> → <b>{n.end_date}</b></span>
                    <span className="px-2.5 py-0.5 rounded-full bg-purple-200 text-purple-900 font-bold">
                      {STATUS_LABELS[n.status] || n.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 1. Đơn xin nghỉ việc: Nhân viên tự gửi — HR/Quản lý tiếp nhận thông tin */}
          {emp.current_status !== "resigned" && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              {user.employee_id === emp.id ? (
                <>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">
                      1. Gửi Đơn xin Nghỉ việc & Kiểm tra Thời hạn Báo trước (Điều 35 / Điều 27 BLLĐ 2019)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Hệ thống tự động đối chiếu loại hợp đồng hiện tại để tính số ngày báo trước tối thiểu (Thử việc: 0 ngày; HĐ &lt;12 tháng: 3 ngày; HĐ 12–36 tháng: 30 ngày; HĐ Vô thời hạn: 45 ngày).
                    </p>
                  </div>

                  {empDetail.resignation_request && (
                    <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs space-y-1">
                      <div className="font-bold text-blue-900">Bạn đã gửi Đơn xin nghỉ việc tới Phòng Nhân sự</div>
                      <div className="text-slate-700">
                        Ngày dự kiến nghỉ: <b>{empDetail.resignation_request.proposed_leave_date}</b> • Lý do: <i>{empDetail.resignation_request.leave_reason}</i>
                      </div>
                      <div className="text-slate-600">{empDetail.resignation_request.notice_check}</div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Ngày dự kiến nghỉ việc</label>
                      <input
                        type="date"
                        value={offboardForm.leave_date}
                        onChange={(e) => setOffboardForm({ ...offboardForm, leave_date: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-600 mb-1">Lý do xin nghỉ việc *</label>
                      <input
                        placeholder="Nhập nguyện vọng / lý do xin nghỉ..."
                        value={offboardForm.leave_reason}
                        onChange={(e) => setOffboardForm({ ...offboardForm, leave_reason: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={async () => {
                        try {
                          const res = await apiFetch<any>("/api/offboarding/check-notice", {
                            method: "POST",
                            body: JSON.stringify({
                              employee_id: emp.id,
                              proposed_leave_date: offboardForm.leave_date,
                              leave_reason: offboardForm.leave_reason,
                            }),
                          });
                          setNoticePreview(res);
                        } catch (e: unknown) {
                          showToast(e instanceof Error ? e.message : "Lỗi kiểm tra thời hạn báo trước");
                        }
                      }}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-3.5 py-2 rounded-xl text-xs cursor-pointer"
                    >
                      Kiểm tra Thời hạn Báo trước (Điều 35/27)
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          const res = await apiFetch<any>("/api/offboarding/employee-request", {
                            method: "POST",
                            body: JSON.stringify({
                              employee_id: emp.id,
                              proposed_leave_date: offboardForm.leave_date,
                              leave_reason: offboardForm.leave_reason,
                            }),
                          });
                          setNoticePreview(res.notice_check);
                          showToast("Đã gửi đơn xin nghỉ việc tới HR & tự động mở Checklist bàn giao!");
                          await onRefreshEmployee(emp.id, asOfDate);
                          await onRefreshAll();
                        } catch (e: unknown) {
                          showToast(e instanceof Error ? e.message : "Không thể gửi đơn xin nghỉ");
                        }
                      }}
                      className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-3.5 py-2 rounded-xl text-xs cursor-pointer"
                    >
                      Gửi Đơn xin Nghỉ việc & Mở Checklist
                    </button>
                  </div>

                  {noticePreview && (
                    <div className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${noticePreview.is_compliant ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"}`}>
                      <div className="font-bold text-slate-900">
                        {noticePreview.is_compliant ? "✅ Đạt quy định báo trước: " : "⚠️ Cảnh báo vi phạm thời hạn báo trước: "}
                        {noticePreview.message}
                      </div>
                      <div className="text-slate-700"><b>Căn cứ áp dụng:</b> {noticePreview.rule_label}</div>
                      {noticePreview.citation && (
                        <div className="text-slate-600 italic">
                          “{noticePreview.citation.summary_quote}” ({noticePreview.citation.document_name} — {noticePreview.citation.document_number})
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">
                      1. Tiếp nhận Đơn xin Nghỉ việc từ Nhân viên
                    </h3>
                    <p className="text-xs text-slate-500">
                      Nhân viên tự chọn ngày dự kiến nghỉ và nhập lý do từ tài khoản cá nhân; HR tiếp nhận thông tin để đối chiếu Checklist và trình phê duyệt.
                    </p>
                  </div>

                  {empDetail.resignation_request ? (
                    <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-blue-950 text-sm">Đã tiếp nhận Đơn xin nghỉ tự nguyện của {emp.full_name}</span>
                        <span className="text-[11px] text-slate-500">
                          Gửi lúc: {new Date(empDetail.resignation_request.submitted_at).toLocaleString("vi-VN")}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                          <span className="text-slate-400 block text-[11px]">Ngày dự kiến nghỉ (NV đề xuất)</span>
                          <span className="font-bold text-slate-900">{empDetail.resignation_request.proposed_leave_date}</span>
                        </div>
                        <div className="bg-white p-2.5 rounded-lg border border-blue-100">
                          <span className="text-slate-400 block text-[11px]">Kiểm tra báo trước (Điều 35/27)</span>
                          <span className={`font-bold ${empDetail.resignation_request.is_compliant ? "text-emerald-700" : "text-red-700"}`}>
                            {empDetail.resignation_request.notice_check}
                          </span>
                        </div>
                        <div className="sm:col-span-2 bg-white p-2.5 rounded-lg border border-blue-100">
                          <span className="text-slate-400 block text-[11px]">Lý do nhân viên tự nhập</span>
                          <span className="font-semibold text-slate-900">{empDetail.resignation_request.leave_reason || "—"}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                      Nhân viên chưa gửi đơn xin nghỉ tự nguyện từ tài khoản cá nhân. (Nếu nghỉ tự nguyện, nhân viên tự đăng nhập để gửi đơn; HR chỉ tạo quyết định bên dưới nếu công ty chủ động Chấm dứt HĐ hoặc nhân viên Nghỉ ngang).
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Checklist Bàn giao & Offboarding (Hiển thị cho mọi vai trò xem, HR Admin thao tác) */}
          {emp.current_status !== "resigned" && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">Quy trình Nghỉ việc & Checklist Bàn giao</h3>
                  <p className="text-xs text-slate-500">
                    {user.role === "hr_admin"
                      ? "Bắt buộc hoàn tất 100% checklist thu hồi tài sản mới được trình Manager/Director duyệt"
                      : "Chế độ Xem (Read-only): Theo dõi tiến độ bàn giao tài sản & công việc"}
                  </p>
                </div>
                {user.role === "hr_admin" && (
                  <button
                    onClick={async () => {
                      await apiFetch("/api/offboarding/initiate", { method: "POST", body: JSON.stringify({ employee_id: emp.id }) });
                      await onRefreshEmployee(emp.id, asOfDate);
                      showToast("Đã khởi tạo Checklist bàn giao!");
                    }}
                    className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-3.5 py-2 rounded-xl cursor-pointer"
                  >
                    Khởi tạo Checklist mẫu
                  </button>
                )}
              </div>

              {totalChecklist === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                  Nhân sự đang làm việc bình thường — chưa có checklist bàn giao nghỉ việc nào được khởi tạo.
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span>Tiến độ bàn giao</span>
                      <span>{completedCount}/{totalChecklist} ({checklistPct}%)</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${checklistPct}%` }} />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {empDetail.checklist.map((it: any) => (
                      <label
                        key={it.id}
                        className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 transition ${
                          it.is_completed ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-white border-slate-200"
                        } ${user.role === "hr_admin" ? "cursor-pointer" : "cursor-default"}`}
                      >
                        <input
                          type="checkbox"
                          disabled={user.role !== "hr_admin"}
                          checked={it.is_completed}
                          onChange={async (e) => {
                            await apiFetch(`/api/offboarding/checklist/${it.id}?is_completed=${e.target.checked}`, { method: "PATCH" });
                            await onRefreshEmployee(emp.id, asOfDate);
                          }}
                        />
                        <div>
                          <span className="font-bold text-[10px] uppercase text-slate-400 block">
                            {CHECKLIST_CATEGORY_LABELS[it.category] || it.category}
                          </span>
                          <span className={it.is_completed ? "line-through" : "font-medium"}>{it.item_name}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {user.role === "hr_admin" && (() => {
                const rr = empDetail.resignation_request;
                const useEmpVoluntary = offboardForm.leave_type === "voluntary" && Boolean(rr?.leave_reason);
                const finalLeaveDate = useEmpVoluntary && rr?.proposed_leave_date ? rr.proposed_leave_date : offboardForm.leave_date;
                const finalLeaveReason = useEmpVoluntary ? rr.leave_reason : offboardForm.leave_reason;

                return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-3 border-t border-slate-200">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Hình thức nghỉ</label>
                      <select value={offboardForm.leave_type} onChange={(e) => setOffboardForm({ ...offboardForm, leave_type: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white">
                        <option value="voluntary">Nghỉ tự nguyện (Theo đơn NV)</option>
                        <option value="terminated">Chấm dứt HĐ từ phía Công ty</option>
                        <option value="unauthorized_absence">Nghỉ ngang không báo trước</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Ngày nghỉ việc</label>
                      {useEmpVoluntary ? (
                        <div className="w-full border border-blue-200 bg-blue-50/70 rounded-lg px-3 py-2 font-bold text-blue-900">
                          {finalLeaveDate} (Theo đơn NV)
                        </div>
                      ) : (
                        <input type="date" value={offboardForm.leave_date} onChange={(e) => setOffboardForm({ ...offboardForm, leave_date: e.target.value })}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2" />
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">
                        {useEmpVoluntary ? "Lý do từ đơn nhân viên" : "Lý do nghỉ việc *"}
                      </label>
                      {useEmpVoluntary ? (
                        <div className="w-full border border-blue-200 bg-blue-50/70 rounded-lg px-3 py-2 text-slate-800 truncate" title={finalLeaveReason}>
                          {finalLeaveReason}
                        </div>
                      ) : (
                        <input
                          placeholder={offboardForm.leave_type === "voluntary" ? "Chờ NV gửi đơn (hoặc nhập ghi chú đơn giấy)..." : "Nhập lý do chấm dứt / nghỉ ngang..."}
                          value={offboardForm.leave_reason}
                          onChange={(e) => setOffboardForm({ ...offboardForm, leave_reason: e.target.value })}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2"
                        />
                      )}
                    </div>
                  </div>

                  <button
                    onClick={async () => {
                      try {
                        const r = await apiFetch<any>("/api/offboarding/submit-approval", {
                          method: "POST",
                          body: JSON.stringify({
                            ...offboardForm,
                            leave_date: finalLeaveDate,
                            leave_reason: finalLeaveReason,
                            employee_id: emp.id,
                          }),
                        });
                        showToast(`Đã trình duyệt thủ tục nghỉ việc tới ${ROLE_LABELS[r.required_approver_role] || r.required_approver_role}!`);
                        await onRefreshAll();
                      } catch (e: unknown) {
                        showToast(e instanceof Error ? e.message : "Chưa đủ điều kiện Offboard");
                      }
                    }}
                    className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
                  >
                    Trình duyệt Nghỉ việc (Đóng đợt & Lưu trữ bất biến)
                  </button>
                </>
                );
              })()}
            </div>
          )}

          {/* Rehire & Rehire Risk (Cho phép cả HR, Dept Manager, Director xem cờ rủi ro) */}
          {(emp.current_status === "resigned" || empDetail.periods.length > 1) && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-blue-600" /> Đánh giá Tuyển dụng lại & Lịch sử Đợt công tác cũ
                  </h3>
                  <p className="text-xs text-slate-500">Các chỉ báo rủi ro được tổng hợp tự động từ lịch sử làm việc trước đây; AI tóm tắt phục vụ tham khảo</p>
                </div>
                {user.role !== "employee" && (
                  <button
                    onClick={async () => {
                      const rk = await apiFetch<any>(`/api/offboarding/rehire-risk/${emp.id}`);
                      setRehireRisk(rk);
                    }}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-3.5 py-2 rounded-xl text-xs cursor-pointer"
                  >
                    Đánh giá hồ sơ tuyển lại
                  </button>
                )}
              </div>

              {rehireRisk && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-2">
                  <div className="font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Kết quả kiểm tra cờ rủi ro (Tham khảo)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className={`px-2.5 py-1 rounded-lg font-semibold ${rehireRisk.flags.unauthorized_absence ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>
                      Nghỉ ngang: {rehireRisk.flags.unauthorized_absence ? "CÓ" : "Không"}
                    </span>
                    <span className={`px-2.5 py-1 rounded-lg font-semibold ${rehireRisk.flags.active_nda ? "bg-amber-200 text-amber-900" : "bg-slate-100 text-slate-700"}`}>
                      NDA đợt cũ còn hạn: {rehireRisk.flags.active_nda ? "CÓ" : "Không"}
                    </span>
                    <span className={`px-2.5 py-1 rounded-lg font-semibold ${rehireRisk.flags.unreturned_assets.length > 0 ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>
                      Tài sản chưa trả: {rehireRisk.flags.unreturned_assets.length}
                    </span>
                  </div>
                  <div className="text-slate-700"><b>AI Tóm tắt:</b> {rehireRisk.ai_summary}</div>
                </div>
              )}

              {user.role === "dept_manager" && emp.current_status === "resigned" && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-start">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Ngày bắt đầu làm lại *</label>
                      <input
                        type="date"
                        value={rehireForm.hire_date}
                        onChange={(e) => setRehireForm({ ...rehireForm, hire_date: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Mức lương tái tuyển dụng (VNĐ) *</label>
                      <MoneyInput
                        value={rehireForm.salary}
                        onChange={(val) => setRehireForm({ ...rehireForm, salary: val })}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Lý do tuyển dụng lại *</label>
                      <input
                        placeholder="Nhập lý do tuyển dụng lại đợt mới..."
                        value={rehireForm.reason}
                        onChange={(e) => setRehireForm({ ...rehireForm, reason: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2"
                      />
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        await apiFetch("/api/offboarding/rehire", { method: "POST", body: JSON.stringify({ ...rehireForm, employee_id: emp.id, department_id: user.department_id }) });
                        showToast("Đã trình duyệt Tuyển dụng lại (Đợt 2) tới Ban Giám đốc!");
                        await onRefreshAll();
                      } catch (e: unknown) {
                        showToast(e instanceof Error ? e.message : "Lỗi gửi đề xuất tuyển lại");
                      }
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl cursor-pointer"
                  >
                    Trình duyệt Tuyển dụng lại (Mở đợt làm việc mới)
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {/* Bảng phụ (Drawer) hiển thị Lương & Thông tin chi tiết Nhân sự */}
      <SlideOverDrawer
        open={infoDrawerOpen}
        onClose={() => setInfoDrawerOpen(false)}
        title={`${emp.full_name} (${emp.employee_code})`}
        subtitle="Bảng thông tin Lương thưởng, Vị trí công tác & Hồ sơ cá nhân"
      >
        {(() => {
          const activeContract = empDetail.contracts?.find((c: any) => c.status === "active") || empDetail.contracts?.[0];
          const latestPeriod = empDetail.periods?.[0];
          const firstHire = empDetail.periods?.[empDetail.periods.length - 1]?.hire_date || latestPeriod?.hire_date;
          let tenureText = "—";
          if (firstHire) {
            const start = new Date(firstHire);
            const now = new Date();
            const totalMonths = Math.max(0, (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth()));
            const yrs = Math.floor(totalMonths / 12);
            const mos = totalMonths % 12;
            tenureText = yrs > 0 ? `${yrs} năm ${mos} tháng` : `${mos} tháng`;
          }
          return (
            <div className="space-y-5 text-xs">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 flex items-center justify-between gap-3">
                <div>
                  <div className="text-emerald-700 font-semibold uppercase text-[11px]">Mức lương hiện tại</div>
                  <div className="text-2xl font-extrabold text-emerald-900 mt-0.5">{emp.current_salary_display}</div>
                </div>
                <div className="text-right">
                  <div className="text-teal-700 font-semibold uppercase text-[11px]">Thâm niên làm việc</div>
                  <div className="text-base font-bold text-teal-950 mt-0.5">{tenureText}</div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">Vị trí & Hợp đồng công tác</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Phòng ban</span>
                    <span className="font-bold text-slate-900">{emp.department_name || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Vị trí làm việc</span>
                    <span className="font-bold text-slate-900">{emp.position_title || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Cấp bậc</span>
                    <span className="font-bold text-slate-900">{emp.level_name || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Trạng thái</span>
                    <span className="font-bold text-slate-900">{STATUS_LABELS[emp.current_status] || emp.current_status}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block text-[11px]">Hợp đồng hiệu lực</span>
                    <span className="font-bold text-slate-900">
                      {activeContract
                        ? `${activeContract.contract_code} • ${CONTRACT_TYPE_LABELS[activeContract.contract_type] || activeContract.contract_type} (Từ ${activeContract.valid_from}${activeContract.valid_to ? ` đến ${activeContract.valid_to}` : " — Vô thời hạn"})`
                        : "Chưa có hợp đồng hiệu lực"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Ngày vào làm (Đợt hiện tại)</span>
                    <span className="font-semibold text-slate-800">{latestPeriod?.hire_date || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Số đợt làm việc</span>
                    <span className="font-semibold text-slate-800">{empDetail.periods?.length || 1} đợt</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">Thông tin cá nhân & Liên hệ</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Số CCCD</span>
                    <span className="font-mono font-bold text-slate-900">{emp.unmasked_national_id || emp.national_id || emp.national_id_display}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Số tài khoản ngân hàng</span>
                    <span className="font-mono font-semibold text-slate-900">{emp.bank_account || "Chưa cập nhật"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Email</span>
                    <span className="font-semibold text-slate-900 break-all">{emp.email || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Số điện thoại</span>
                    <span className="font-semibold text-slate-900">{emp.phone_display || "—"}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block text-[11px]">Địa chỉ thường trú</span>
                    <span className="font-semibold text-slate-900">{emp.permanent_address || "Chưa cập nhật"}</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </SlideOverDrawer>

      {previewContract && (
        <ContractPreviewModal
          data={{
            contract_code: previewContract.contract_code,
            contract_type_label: String(previewContract.contract_code || "").startsWith("PL-")
              ? `Phụ lục điều chỉnh (${CONTRACT_TYPE_LABEL[previewContract.contract_type] || previewContract.contract_type})`
              : CONTRACT_TYPE_LABEL[previewContract.contract_type] || previewContract.contract_type,
            employee_code: emp.employee_code,
            full_name: emp.full_name,
            national_id: previewContract.unmasked_national_id || emp.unmasked_national_id || emp.national_id || emp.national_id_display,
            department_name: emp.department_name || "GTS Việt Nam",
            position_title: previewContract.position_title,
            salary_formatted: previewContract.salary != null ? formatVND(previewContract.salary) : emp.current_salary_display,
            valid_from: previewContract.valid_from,
            valid_to: previewContract.valid_to || "Không xác định thời hạn",
            reason: previewContract.reason || "",
            signed_at: previewContract.employee_signed_at || null,
            signature_data_url: previewContract.signature_data_url || null,
            signature_hash: previewContract.signature_hash || null,
            signer_ip: previewContract.signer_ip || null,
            sign_declined_at: previewContract.sign_declined_at || null,
            sign_decline_reason: previewContract.sign_decline_reason || null,
            sign_declined_by_name: previewContract.sign_declined_by_name || null,
          }}
          canSign={!previewContract.employee_signed_at && previewContract.status === "active" && user.employee_id === emp.id}
          onSignClick={() => {
            setSigningContract(previewContract);
            setPreviewContract(null);
          }}
          canDecline={
            !previewContract.employee_signed_at &&
            (previewContract.status === "active" || previewContract.status === "pending_review" || previewContract.status === "pending_approval") &&
            (user.employee_id === emp.id || user.role === "hr_admin" || user.role === "director")
          }
          onDeclineClick={() => {
            setDeclineSignTarget(previewContract);
            setDeclineSignReason("");
            setPreviewContract(null);
          }}
          onClose={() => setPreviewContract(null)}
          onDownloadDocx={async (includeSignatures: boolean) => {
            const salaryStr = previewContract.salary != null ? formatVND(previewContract.salary) : emp.current_salary_display;
            await exportContractDocx({
              contract_code: previewContract.contract_code,
              employee_code: emp.employee_code,
              full_name: emp.full_name,
              national_id: previewContract.unmasked_national_id || emp.unmasked_national_id || emp.national_id || emp.national_id_display,
              position_title: previewContract.position_title,
              contract_type_label: String(previewContract.contract_code || "").startsWith("PL-")
                ? `Phụ lục điều chỉnh (${CONTRACT_TYPE_LABEL[previewContract.contract_type] || previewContract.contract_type})`
                : CONTRACT_TYPE_LABEL[previewContract.contract_type] || previewContract.contract_type,
              salary_formatted: salaryStr,
              valid_from: previewContract.valid_from,
              valid_to: previewContract.valid_to || "Không xác định thời hạn",
              reason: previewContract.reason || "",
              signed_at: previewContract.employee_signed_at || null,
              signature_data_url: previewContract.signature_data_url || null,
              signature_hash: previewContract.signature_hash || null,
              signer_ip: previewContract.signer_ip || null,
              include_signatures: includeSignatures,
            });
            showToast(includeSignatures ? "Đã tải file Word (.docx) kèm chữ ký & con dấu!" : "Đã tải file Word (.docx) bản in sạch!");
          }}
        />
      )}

      {signingContract && (
        <SignatureModal
          contractCode={signingContract.contract_code}
          employeeName={emp.full_name}
          onClose={() => setSigningContract(null)}
          onConfirmSign={async (password, signatureDataUrl) => {
            const res = await apiFetch<any>(`/api/contracts/${signingContract.id}/sign`, {
              method: "POST",
              body: JSON.stringify({ password, signature_data_url: signatureDataUrl }),
            });
            showToast(`Đã ký xác thực hợp đồng thành công (SHA-256: ${String(res.signature_hash || "").slice(0, 12)}...)!`);
            await onRefreshEmployee(emp.id, asOfDate);
            await onRefreshAll();
          }}
        />
      )}

      {/* MODAL PHẢN HỒI NGƯỢC KHI SAI THÔNG TIN HỢP ĐỒNG */}
      {feedbackContract && (
        <div
          onClick={() => setFeedbackContract(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <MessageSquareWarning className="w-5 h-5 text-orange-600" />
              Báo sai thông tin Hợp đồng ({feedbackContract.contract_code})
            </h3>
            <p className="text-xs text-slate-600">
              Nội dung phản hồi sẽ được gửi ngược trực tiếp về Phòng Nhân sự (HR) để chỉnh sửa lại thông tin / mức lương trước khi trình Ban Giám đốc.
            </p>
            <textarea
              rows={4}
              value={feedbackNote}
              onChange={(e) => setFeedbackNote(e.target.value)}
              placeholder="Ghi rõ thông tin bị sai (VD: Sai mức lương thỏa thuận, sai ngày hiệu lực hoặc chức danh)..."
              className="w-full border border-slate-300 rounded-xl p-3 text-xs focus:outline-none focus:border-orange-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFeedbackContract(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!feedbackNote.trim()) {
                    showToast("Vui lòng nhập nội dung phản hồi thông tin bị sai.");
                    return;
                  }
                  try {
                    const res = await apiFetch<any>(`/api/contracts/${feedbackContract.id}/confirm-review`, {
                      method: "POST",
                      body: JSON.stringify({ action: "feedback", feedback_note: feedbackNote.trim() }),
                    });
                    showToast(res.message || "Đã gửi phản hồi ngược về HR!");
                    setFeedbackContract(null);
                    setFeedbackNote("");
                    await onRefreshEmployee(emp.id, asOfDate);
                    await onRefreshAll();
                  } catch (e: unknown) {
                    showToast(e instanceof Error ? e.message : "Không thể gửi phản hồi");
                  }
                }}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold cursor-pointer"
              >
                Gửi phản hồi ngược về HR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL HR CHỈNH SỬA & GỬI LẠI HỢP ĐỒNG SAU PHẢN HỒI */}
      {revisingContract && (
        <div
          onClick={() => setRevisingContract(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-orange-600" />
              HR Chỉnh sửa &amp; Gửi lại Hợp đồng ({revisingContract.contract_code})
            </h3>
            {revisingContract.feedback_note && (
              <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-900">
                <b>Phản hồi cần sửa:</b> {revisingContract.feedback_note}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Loại hợp đồng</label>
                <select
                  value={reviseForm.contract_type}
                  onChange={(e) => setReviseForm({ ...reviseForm, contract_type: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                >
                  <option value="probation">Hợp đồng Thử việc</option>
                  <option value="fixed_term">Xác định thời hạn</option>
                  <option value="indefinite">Không xác định thời hạn</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Vị trí</label>
                <select
                  value={reviseForm.position_id}
                  onChange={(e) => setReviseForm({ ...reviseForm, position_id: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                >
                  {meta.positions.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Mức lương mới (VNĐ)</label>
                <MoneyInput
                  value={Number(revisingContract?.salary || 0)}
                  onChange={(val) => setReviseForm({ ...reviseForm, salary: val })}
                  readOnly
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Lương tham chiếu (Điều 26)</label>
                <MoneyInput
                  value={Number(revisingContract?.base_salary_reference || revisingContract?.salary || 0)}
                  onChange={(val) => setReviseForm({ ...reviseForm, base_salary_reference: val })}
                  readOnly
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Ngày bắt đầu</label>
                <input
                  type="date"
                  value={reviseForm.valid_from}
                  onChange={(e) => setReviseForm({ ...reviseForm, valid_from: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Ngày hết hạn (trống nếu VTH)</label>
                <input
                  type="date"
                  value={reviseForm.valid_to}
                  onChange={(e) => setReviseForm({ ...reviseForm, valid_to: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Gia hạn thời gian xác nhận</label>
                <select
                  value={reviseForm.confirmation_hours}
                  onChange={(e) => setReviseForm({ ...reviseForm, confirmation_hours: Number(e.target.value) })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                >
                  <option value={24}>24 giờ</option>
                  <option value={48}>48 giờ</option>
                  <option value={72}>72 giờ</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Ghi chú điều chỉnh *</label>
                <input
                  value={reviseForm.reason}
                  onChange={(e) => setReviseForm({ ...reviseForm, reason: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevisingContract(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiFetch<any>(`/api/contracts/${revisingContract.id}/revise`, {
                      method: "PATCH",
                      body: JSON.stringify({
                        ...reviseForm,
                        salary: Number(revisingContract.salary),
                        base_salary_reference: Number(revisingContract.base_salary_reference || revisingContract.salary),
                        valid_to: reviseForm.valid_to || null,
                      }),
                    });
                    showToast(res.message || "Đã cập nhật và gửi lại xác nhận!");
                    setRevisingContract(null);
                    await onRefreshEmployee(emp.id, asOfDate);
                    await onRefreshAll();
                  } catch (e: unknown) {
                    showToast(e instanceof Error ? e.message : "Không thể cập nhật hợp đồng");
                  }
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Lưu &amp; Gửi lại cho Nhân sự &amp; Trưởng phòng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TỪ CHỐI KÝ HỢP ĐỒNG (BẮT BUỘC NHẬP LÝ DO — CHO CẢ NHÂN SỰ & HR) */}
      {declineSignTarget && (
        <div
          onClick={() => setDeclineSignTarget(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <XCircle className="w-5 h-5 text-red-600" />
              Từ chối ký Hợp đồng ({declineSignTarget.contract_code})
            </h3>
            <p className="text-xs text-slate-600">
              Bắt buộc nhập rõ lý do từ chối ký. Lý do sẽ được lưu vĩnh viễn vào Nhật ký Kiểm toán và gửi thông báo ngay cho các bên liên quan (HR, Nhân sự, Trưởng phòng, Ban Giám đốc).
            </p>
            <textarea
              rows={4}
              value={declineSignReason}
              onChange={(e) => setDeclineSignReason(e.target.value)}
              placeholder="Nhập lý do từ chối ký hợp đồng (Bắt buộc)..."
              className="w-full border border-slate-300 rounded-xl p-3 text-xs focus:outline-none focus:border-red-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclineSignTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!declineSignReason.trim()) {
                    showToast("Bắt buộc nhập lý do khi từ chối ký hợp đồng.");
                    return;
                  }
                  try {
                    const res = await apiFetch<any>(`/api/contracts/${declineSignTarget.id}/decline-sign`, {
                      method: "POST",
                      body: JSON.stringify({ reason: declineSignReason.trim() }),
                    });
                    showToast(res.message || "Đã ghi nhận từ chối ký hợp đồng!");
                    setDeclineSignTarget(null);
                    setDeclineSignReason("");
                    await onRefreshEmployee(emp.id, asOfDate);
                    await onRefreshAll();
                  } catch (e: unknown) {
                    showToast(e instanceof Error ? e.message : "Không thể từ chối ký hợp đồng");
                  }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Xác nhận Từ chối ký
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
