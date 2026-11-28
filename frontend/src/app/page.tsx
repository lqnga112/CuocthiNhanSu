"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiFetch, AuthUser, clearAuthSession, DEMO_MODE, getStoredUser,
  getTimeWarpDays, setAuthSession, setTimeWarpDays,
} from "@/lib/api";
import LoginScreen from "@/components/LoginScreen";
import EmployeeProfile360 from "@/components/EmployeeProfile360";
import SystemAdminPanel from "@/components/SystemAdminPanel";
import {
  AUDIT_ACTION_LABELS, CONTRACT_TYPE_LABELS, EDU_LEVEL_LABELS, EMP_STATUS_LABELS,
  ENTITY_TYPE_LABELS, EXTRACTION_SOURCE_LABELS, formatApprovalPayload,
  formatAuditDetails, REQUEST_TYPE_LABELS, ROLE_LABELS, STATUS_LABELS,
} from "@/lib/labels";
import {
  AlertTriangle, Bell, BookOpen, CheckCircle2, Clock, Copy, Eye, ExternalLink, FileDown, KeyRound,
  LogOut, Search, Settings, ShieldAlert, Sparkles, UserCheck, UserPlus, Users, X, XCircle,
} from "lucide-react";

interface MetaData {
  departments: { id: string; code: string; name: string }[];
  positions: { id: string; code: string; title: string; required_education_level: string; is_management_role: boolean }[];
  configs: { key: string; value: string; description: string }[];
}

interface EmployeeRow {
  id: string;
  employee_code: string;
  full_name: string;
  national_id_display: string;
  phone_display: string;
  email: string;
  department_id: string;
  department_name: string;
  position_id: string;
  position_title: string;
  required_education_level: string;
  level_name: string;
  current_status: string;
  current_salary_display: string;
}

export default function TalentFlowHome() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<{ email: string; full_name: string; role: string }[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<"alerts" | "onboarding" | "employees" | "approvals" | "legal_book" | "audit" | "admin">("alerts");
  const [alertFilter, setAlertFilter] = useState<"expiring" | "probation" | "dieu20">("expiring");
  const [horizonDays, setHorizonDays] = useState<number>(30);
  const [warpDays, setWarpDaysState] = useState(0);
  const [meta, setMeta] = useState<MetaData>({ departments: [], positions: [], configs: [] });
  const [toast, setToast] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<{ system_date: string; horizon_days?: number; expiring_soon: any[]; probation_due: any[]; dieu_20_grace: any[] } | null>(null);

  // Onboarding
  const [mlForm, setMlForm] = useState({ email: "", target_department_id: "", target_position_id: "", proposed_salary: 15000000 });
  const [createdLink, setCreatedLink] = useState<{ magic_link: string; email_status: { sent: boolean; note: string } } | null>(null);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [approvedOnboardResult, setApprovedOnboardResult] = useState<any | null>(null);
  const [viewingAttachment, setViewingAttachment] = useState<{ filename: string; mime: string; dataB64: string } | null>(null);
  const [rejectSubTargetId, setRejectSubTargetId] = useState<string | null>(null);
  const [rejectSubReason, setRejectSubReason] = useState("");

  // Change Password Modal
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current_password: "", new_password: "", confirm_password: "" });
  const [showPwdText, setShowPwdText] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);
  const [pwdLoading, setPwdLoading] = useState(false);

  // Directory & Profile 360
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [empDetail, setEmpDetail] = useState<any | null>(null);
  const [timelineData, setTimelineData] = useState<{ timeline: any[]; snapshot: any | null }>({ timeline: [], snapshot: null });
  const [asOfDate, setAsOfDate] = useState<string>("");

  // Approvals & Reject Modal
  const [approvals, setApprovals] = useState<any[]>([]);
  const [approvalFilter, setApprovalFilter] = useState<"pending" | "all">("pending");
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // Audit Logs, Notifications, Legal Rulebook & Labor Book (NĐ 145/2020)
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [rulebook, setRulebook] = useState<any | null>(null);
  const [laborBook, setLaborBook] = useState<{ summary_01_pli: any; records: any[] } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const loadAll = useCallback(async (activeUser: AuthUser) => {
    try {
      const m = await apiFetch<MetaData>("/api/meta");
      setMeta(m);
      if (m.departments.length) {
        setMlForm((f) => ({
          ...f,
          target_department_id: f.target_department_id || m.departments[0].id,
          target_position_id: f.target_position_id || m.positions[1]?.id || m.positions[0]?.id || "",
        }));
      }
      const [emps, al, subs, apps, logs, notifs, rb, lb] = await Promise.all([
        apiFetch<EmployeeRow[]>("/api/employees"),
        apiFetch<any>(`/api/alerts?horizon_days=${horizonDays}`),
        apiFetch<any[]>("/api/onboarding/submissions"),
        apiFetch<any[]>("/api/approvals"),
        apiFetch<any[]>("/api/audit-logs"),
        apiFetch<any[]>("/api/notifications"),
        apiFetch<any>("/api/rulebook"),
        apiFetch<any>("/api/labor-book"),
      ]);
      setEmployees(emps);
      setAlerts(al);
      setSubmissions(subs);
      setApprovals(apps);
      setAuditLogs(logs);
      setNotifications(notifs);
      setRulebook(rb);
      setLaborBook(lb);
      if (activeUser.role === "employee" && emps.length > 0) {
        selectEmployee(emps[0].id);
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Lỗi tải dữ liệu");
    }
  }, []);

  useEffect(() => {
    const onExpired = () => {
      clearAuthSession();
      setUser(null);
      setAuthError("Phiên đăng nhập cũ đã hết hiệu lực. Vui lòng đăng nhập lại (mật khẩu mặc định: 1).");
    };
    window.addEventListener("tf-session-expired", onExpired);
    return () => window.removeEventListener("tf-session-expired", onExpired);
  }, []);

  useEffect(() => {
    setWarpDaysState(getTimeWarpDays());
    const stored = getStoredUser();
    if (stored) {
      setUser(stored);
      loadAll(stored);
    }
    if (DEMO_MODE) {
      apiFetch<{ enabled: boolean; accounts: any[] }>("/api/auth/demo-accounts")
        .then((d) => { if (d.enabled) setDemoAccounts(d.accounts); })
        .catch(() => {});
    }
  }, [loadAll]);

  async function doLogin(email: string, password: string) {
    setAuthError(null);
    try {
      const res = await apiFetch<{ access_token: string; user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setAuthSession(res.access_token, res.user);
      setUser(res.user);
      setSelectedEmpId(null);
      setEmpDetail(null);
      await loadAll(res.user);
      showToast(`Đăng nhập thành công: ${res.user.full_name}`);
    } catch (e: unknown) {
      setAuthError(e instanceof Error ? e.message : "Đăng nhập thất bại");
    }
  }

  async function selectEmployee(id: string, customAsOf?: string) {
    setSelectedEmpId(id);
    const det = await apiFetch<any>(`/api/employees/${id}/detail`);
    setEmpDetail(det);
    const q = customAsOf ? `?as_of=${customAsOf}` : "";
    const tl = await apiFetch<any>(`/api/employees/${id}/timeline${q}`);
    setTimelineData(tl);
  }

  async function changeTimeWarp(days: number) {
    setTimeWarpDays(days);
    setWarpDaysState(days);
    if (user) {
      const al = await apiFetch<any>("/api/alerts");
      setAlerts(al);
    }
    showToast(days === 0 ? "Đã trả đồng hồ nghiệp vụ về hiện tại (+0 ngày)" : `Time-Warp kích hoạt: +${days} ngày`);
  }

  const filteredEmployees = useMemo(() => {
    return employees.filter((e) => {
      const matchText =
        e.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        e.employee_code.toLowerCase().includes(searchTerm.toLowerCase());
      const matchStatus = statusFilter === "all" || e.current_status === statusFilter;
      const matchDept = deptFilter === "all" || e.department_id === deptFilter;
      return matchText && matchStatus && matchDept;
    });
  }, [employees, searchTerm, statusFilter, deptFilter]);

  const pendingApprovalsCount = approvals.filter((a) => a.status === "pending").length;
  const pendingSubmissionsCount = submissions.filter((s) => s.status === "pending").length;
  const activeCount = employees.filter((e) => e.current_status === "active").length;
  const probationCount = employees.filter((e) => e.current_status === "probation").length;

  if (!user) {
    return <LoginScreen demoAccounts={demoAccounts} onLogin={doLogin} authError={authError} />;
  }

  const navItems = [
    { id: "alerts" as const, label: "Tổng quan & Cảnh báo", icon: Bell, badge: alerts ? alerts.expiring_soon.length + alerts.dieu_20_grace.length : 0 },
    { id: "onboarding" as const, label: "Tiếp nhận Nhân sự", icon: UserPlus, badge: pendingSubmissionsCount },
    { id: "employees" as const, label: "Nhân sự 360°", icon: Users, badge: 0 },
    { id: "approvals" as const, label: "Hàng chờ Phê duyệt", icon: UserCheck, badge: pendingApprovalsCount },
    { id: "legal_book" as const, label: "Pháp lý & Sổ Lao động", icon: BookOpen, badge: 0 },
    { id: "audit" as const, label: "Nhật ký Kiểm toán", icon: ShieldAlert, badge: 0 },
    ...(user.role === "hr_admin" || user.role === "director"
      ? [{ id: "admin" as const, label: "Quản trị & Cấu hình", icon: Settings, badge: 0 }]
      : []),
  ];

  const activeAlertRows =
    alertFilter === "expiring"
      ? alerts?.expiring_soon || []
      : alertFilter === "probation"
      ? alerts?.probation_due || []
      : alerts?.dieu_20_grace || [];

  return (
    <div className="min-h-screen flex bg-slate-100">
      {/* Persistent SaaS Sidebar */}
      <aside className="w-64 bg-slate-950 text-slate-200 hidden md:flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-extrabold shadow">
              TF
            </div>
            <div>
              <div className="font-bold text-white leading-none">TalentFlow AI</div>
              <div className="text-[11px] text-blue-400 font-medium mt-1">GTS Việt Nam • Enterprise V5</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  active ? "bg-blue-600 text-white shadow-sm" : "text-slate-400 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge > 0 && (
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${active ? "bg-white text-blue-700" : "bg-red-500/20 text-red-300"}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs space-y-3">
          <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-slate-400 text-[10px] uppercase font-bold">Tài khoản hiện tại</div>
            <div className="font-semibold text-white mt-0.5 truncate">{user.full_name}</div>
            <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
              {ROLE_LABELS[user.role] || user.role}
            </span>
          </div>
          <button
            onClick={() => {
              setPwdError(null);
              setPwdSuccess(null);
              setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
              setPwdModalOpen(true);
            }}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-slate-900 hover:bg-blue-600 text-slate-300 hover:text-white transition cursor-pointer font-medium"
          >
            <KeyRound className="w-3.5 h-3.5" /> Đổi mật khẩu
          </button>
          <button
            onClick={() => {
              clearAuthSession();
              setUser(null);
            }}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-slate-900 hover:bg-red-600 text-slate-300 hover:text-white transition cursor-pointer font-medium"
          >
            <LogOut className="w-3.5 h-3.5" /> Đăng xuất
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <h1 className="font-bold text-slate-900 text-lg">
              {navItems.find((n) => n.id === tab)?.label || "TalentFlow AI"}
            </h1>
            {alerts && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-lg border border-slate-200">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                Ngày nghiệp vụ: <b>{alerts.system_date}</b>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {DEMO_MODE && user.role !== "employee" && (
              <div className="flex items-center gap-1 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200 text-xs">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span className="text-amber-900 font-semibold mr-1">Time-Warp:</span>
                {[0, 15, 30].map((d) => (
                  <button
                    key={d}
                    onClick={() => changeTimeWarp(d)}
                    className={`px-2 py-0.5 rounded-lg font-bold transition cursor-pointer ${
                      warpDays === d ? "bg-amber-500 text-slate-950 shadow-sm" : "hover:bg-amber-100 text-amber-800"
                    }`}
                  >
                    +{d}d
                  </button>
                ))}
              </div>
            )}

            {DEMO_MODE && demoAccounts.length > 0 && (
              <select
                value={user.email}
                onChange={(e) => doLogin(e.target.value, "1")}
                className="bg-slate-50 border border-slate-300 text-xs font-semibold rounded-xl px-3 py-1.5 text-slate-700 cursor-pointer hover:border-blue-500 transition"
                title="Chuyển đổi nhanh vai trò"
              >
                {demoAccounts.map((a) => (
                  <option key={a.email} value={a.email}>
                    [{ROLE_LABELS[a.role] || a.role}] {a.full_name.split(" (")[0]}
                  </option>
                ))}
              </select>
            )}

            {/* Chuông Thông báo (Notifications Bell) */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition"
                title="Thông báo hệ thống"
              >
                <Bell className="w-4 h-4" />
                {notifications.filter((n) => !n.is_read).length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {notifications.filter((n) => !n.is_read).length}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b flex items-center justify-between text-xs font-bold">
                    <span>Thông báo ({notifications.length})</span>
                    <button
                      onClick={async () => {
                        await apiFetch("/api/notifications/read-all", { method: "POST" });
                        setNotifications((prev) => prev.map((x) => ({ ...x, is_read: true })));
                      }}
                      className="text-blue-600 hover:underline font-medium cursor-pointer"
                    >
                      Đánh dấu đã đọc
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-slate-400">Chưa có thông báo mới.</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`p-3 ${n.is_read ? "bg-white text-slate-500" : "bg-blue-50/60 text-slate-900"}`}>
                          <div className="font-bold">{n.title}</div>
                          <div className="mt-0.5">{n.message}</div>
                          <div className="text-[10px] text-slate-400 mt-1">{new Date(n.created_at).toLocaleString("vi-VN")}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Nav */}
        <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex gap-2 overflow-x-auto text-xs font-semibold">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${
                tab === item.id ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {toast && (
          <div className="fixed bottom-5 right-5 z-[100] bg-slate-900 text-white text-sm px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Change Password Modal */}
        {pwdModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPwdError(null);
                setPwdSuccess(null);
                if (!pwdForm.current_password) {
                  setPwdError("Vui lòng nhập mật khẩu hiện tại của bạn.");
                  return;
                }
                if (!pwdForm.new_password.trim()) {
                  setPwdError("Vui lòng nhập mật khẩu mới (không được để trống).");
                  return;
                }
                if (pwdForm.new_password !== pwdForm.confirm_password) {
                  setPwdError("Mật khẩu nhập lại không khớp với mật khẩu mới! Vui lòng kiểm tra lại.");
                  return;
                }
                if (pwdForm.new_password.trim() === pwdForm.current_password) {
                  setPwdError("Mật khẩu mới đang trùng với mật khẩu hiện tại. Vui lòng chọn mật khẩu khác.");
                  return;
                }
                setPwdLoading(true);
                try {
                  const res = await apiFetch<{ message: string }>("/api/auth/change-password", {
                    method: "POST",
                    body: JSON.stringify({
                      current_password: pwdForm.current_password,
                      new_password: pwdForm.new_password,
                    }),
                  });
                  setPwdSuccess(res.message || "Đã đổi mật khẩu đăng nhập thành công!");
                  setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
                  showToast("Đã đổi mật khẩu đăng nhập thành công!");
                } catch (ex: unknown) {
                  setPwdError(ex instanceof Error ? ex.message : "Không thể đổi mật khẩu. Vui lòng thử lại.");
                } finally {
                  setPwdLoading(false);
                }
              }}
              className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2 text-base">
                  <KeyRound className="w-4 h-4 text-blue-600" /> Đổi mật khẩu cá nhân
                </h3>
                <button
                  type="button"
                  onClick={() => setPwdModalOpen(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {pwdError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-300 text-xs text-red-800 font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{pwdError}</span>
                </div>
              )}

              {pwdSuccess && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-800 font-semibold flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{pwdSuccess}</span>
                </div>
              )}

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mật khẩu hiện tại đang dùng *</label>
                  <input
                    type={showPwdText ? "text" : "password"}
                    value={pwdForm.current_password}
                    onChange={(e) => {
                      setPwdError(null);
                      setPwdForm({ ...pwdForm, current_password: e.target.value });
                    }}
                    placeholder="Nhập mật khẩu hiện tại..."
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mật khẩu mới *</label>
                  <input
                    type={showPwdText ? "text" : "password"}
                    value={pwdForm.new_password}
                    onChange={(e) => {
                      setPwdError(null);
                      setPwdForm({ ...pwdForm, new_password: e.target.value });
                    }}
                    placeholder="Nhập mật khẩu mới..."
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Xác nhận lại mật khẩu mới *</label>
                  <input
                    type={showPwdText ? "text" : "password"}
                    value={pwdForm.confirm_password}
                    onChange={(e) => {
                      setPwdError(null);
                      setPwdForm({ ...pwdForm, confirm_password: e.target.value });
                    }}
                    placeholder="Nhập lại mật khẩu mới..."
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={showPwdText}
                    onChange={(e) => setShowPwdText(e.target.checked)}
                  />
                  Hiển thị mật khẩu đã nhập
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPwdModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={pwdLoading}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {pwdLoading ? "Đang kiểm tra..." : "Cập nhật Mật khẩu"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Onboarding Attachment Preview Modal */}
        {viewingAttachment && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-bold text-sm text-slate-900">
                  Tài liệu đính kèm ứng viên: {viewingAttachment.filename}
                </div>
                <button onClick={() => setViewingAttachment(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
                Bảo mật Luật BVDLCN 91/2025/QH15: Tệp ảnh gốc này chỉ lưu tạm phục vụ đối chiếu và sẽ tự động xóa vĩnh viễn ngay khi HR bấm Duyệt hoặc Từ chối.
              </p>
              <div className="border rounded-xl overflow-hidden bg-slate-100 max-h-[65vh] flex items-center justify-center p-2">
                {viewingAttachment.mime.startsWith("image/") ? (
                  <img src={viewingAttachment.dataB64} alt={viewingAttachment.filename} className="max-h-[60vh] object-contain" />
                ) : (
                  <iframe src={viewingAttachment.dataB64} title={viewingAttachment.filename} className="w-full h-[55vh]" />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Reject Onboarding Submission Modal */}
        {rejectSubTargetId && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <h3 className="font-bold text-slate-900">Từ chối hồ sơ tiếp nhận & Cấp lại liên kết</h3>
              <textarea
                rows={3}
                value={rejectSubReason}
                onChange={(e) => setRejectSubReason(e.target.value)}
                placeholder="Nhập lý do yêu cầu ứng viên bổ sung lại (VD: Ảnh mờ, sai số CCCD)..."
                className="w-full border border-slate-300 rounded-xl p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { setRejectSubTargetId(null); setRejectSubReason(""); }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  onClick={async () => {
                    if (!rejectSubReason.trim()) return showToast("Vui lòng nhập lý do từ chối!");
                    try {
                      const r = await apiFetch<any>(`/api/onboarding/submissions/${rejectSubTargetId}/reject`, {
                        method: "POST",
                        body: JSON.stringify({ reject_reason: rejectSubReason, reissue_magic_link: true }),
                      });
                      setRejectSubTargetId(null);
                      setRejectSubReason("");
                      if (r.reissued_magic_link) {
                        setCreatedLink({
                          magic_link: r.reissued_magic_link,
                          email_status: r.email_status || { sent: false, note: "Đã phát hành lại liên kết mới cho ứng viên nộp lại." },
                        });
                      }
                      showToast("Đã từ chối hồ sơ và sinh liên kết mới cho ứng viên nộp lại.");
                      await loadAll(user);
                    } catch (e: unknown) {
                      showToast(e instanceof Error ? e.message : "Lỗi từ chối hồ sơ");
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Từ chối & Phát hành lại Link
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Reject Modal */}
        {rejectTargetId && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <h3 className="font-bold text-slate-900">Từ chối yêu cầu phê duyệt</h3>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Nhập lý do từ chối (bắt buộc)..."
                className="w-full border border-slate-300 rounded-xl p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button onClick={() => { setRejectTargetId(null); setRejectReason(""); }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
                  Hủy
                </button>
                <button
                  onClick={async () => {
                    if (!rejectReason.trim()) return showToast("Vui lòng nhập lý do từ chối!");
                    try {
                      await apiFetch(`/api/approvals/${rejectTargetId}/decide`, {
                        method: "POST",
                        body: JSON.stringify({ decision: "rejected", reject_reason: rejectReason }),
                      });
                      setRejectTargetId(null);
                      setRejectReason("");
                      showToast("Đã từ chối yêu cầu.");
                      await loadAll(user);
                    } catch (e: unknown) {
                      showToast(e instanceof Error ? e.message : "Lỗi từ chối");
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Xác nhận Từ chối
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* TAB 1: DASHBOARD & ALERTS */}
          {tab === "alerts" && alerts && (
            <div className="space-y-6">
              {/* 4 KPI Stat Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: "Nhân sự chính thức", val: activeCount, sub: "Đang hoạt động", color: "text-emerald-600", bg: "bg-emerald-50 border-emerald-200" },
                  { label: "Đang thử việc", val: probationCount, sub: "Theo dõi Điều 25", color: "text-amber-600", bg: "bg-amber-50 border-amber-200" },
                  { label: "HĐ sắp hết hạn", val: alerts.expiring_soon.length, sub: `Trong ${horizonDays} ngày tới`, color: "text-red-600", bg: "bg-red-50 border-red-200" },
                  { label: "Chờ phê duyệt", val: pendingApprovalsCount, sub: "Hàng chờ quyết định", color: "text-blue-600", bg: "bg-blue-50 border-blue-200" },
                ].map((kpi, i) => (
                  <div key={i} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-slate-500">{kpi.label}</div>
                      <div className={`text-3xl font-extrabold mt-1 ${kpi.color}`}>{kpi.val}</div>
                      <div className="text-[11px] text-slate-400 mt-1">{kpi.sub}</div>
                    </div>
                    <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center font-bold text-lg ${kpi.bg} ${kpi.color}`}>
                      {kpi.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* Segmented Alert Table */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "expiring" as const, label: `Sắp hết hạn ≤${horizonDays} ngày (${alerts.expiring_soon.length})` },
                      { id: "probation" as const, label: `Đến hạn đánh giá thử việc (${alerts.probation_due.length})` },
                      { id: "dieu20" as const, label: `Quá hạn Điều 20 (${alerts.dieu_20_grace.length})` },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setAlertFilter(t.id)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition ${
                          alertFilter === t.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500 font-medium">Tầm nhìn cảnh báo:</span>
                    {[7, 14, 30, 60].map((d) => (
                      <button
                        key={d}
                        onClick={async () => {
                          setHorizonDays(d);
                          const al = await apiFetch<any>(`/api/alerts?horizon_days=${d}`);
                          setAlerts(al);
                        }}
                        className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition ${
                          horizonDays === d ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {d} ngày
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                      <tr>
                        <th className="p-3.5 text-left">Nhân sự</th>
                        <th className="p-3.5 text-left">Phòng ban</th>
                        <th className="p-3.5 text-left">Số HĐ</th>
                        <th className="p-3.5 text-left">Loại</th>
                        <th className="p-3.5 text-left">Ngày hết hạn</th>
                        <th className="p-3.5 text-center">Còn lại</th>
                        <th className="p-3.5 text-right">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeAlertRows.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50">
                          <td className="p-3.5">
                            <div className="font-bold text-slate-800">{a.full_name}</div>
                            <div className="text-xs text-slate-400 font-mono">{a.employee_code}</div>
                          </td>
                          <td className="p-3.5 text-xs text-slate-600">{a.department_name}</td>
                          <td className="p-3.5 font-mono text-xs">{a.contract_code}</td>
                          <td className="p-3.5 text-xs">{CONTRACT_TYPE_LABELS[a.contract_type] || a.contract_type}</td>
                          <td className="p-3.5 text-xs font-medium">{a.valid_to}</td>
                          <td className="p-3.5 text-center">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                              a.days_remaining < 0 ? "bg-purple-100 text-purple-700" : a.days_remaining <= 10 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"
                            }`}>
                              {a.days_remaining} ngày
                            </span>
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              onClick={() => {
                                setTab("employees");
                                selectEmployee(a.employee_id);
                              }}
                              className="text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                            >
                              {alertFilter === "probation" ? "Đánh giá Thử việc (Điều 27)" : "Mở Hồ sơ 360°"}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {activeAlertRows.length === 0 && (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-slate-400 text-sm">
                            Hiện không có hợp đồng nào chạm ngưỡng cảnh báo trong {horizonDays} ngày tới tính từ {alerts.system_date}.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ONBOARDING */}
          {tab === "onboarding" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {user.role === "hr_admin" && (
                <div className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3.5 h-fit">
                  <h2 className="font-bold text-slate-900">Khởi tạo Liên kết Tiếp nhận (Magic Link)</h2>
                  <p className="text-xs text-slate-500">Liên kết bảo mật dùng 1 lần (hiệu lực 24 giờ). Nhân sự mới tự nộp hồ sơ vào hàng chờ trước khi HR duyệt chính thức.</p>
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Email nhân sự mới *</label>
                      <input placeholder="ungvien@gmail.com" value={mlForm.email} onChange={(e) => setMlForm({ ...mlForm, email: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Phòng ban dự kiến</label>
                      <select value={mlForm.target_department_id} onChange={(e) => setMlForm({ ...mlForm, target_department_id: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2">
                        {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Vị trí công tác</label>
                      <select value={mlForm.target_position_id} onChange={(e) => setMlForm({ ...mlForm, target_position_id: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2">
                        {meta.positions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Mức lương đề xuất (VNĐ)</label>
                      <input type="number" value={mlForm.proposed_salary} onChange={(e) => setMlForm({ ...mlForm, proposed_salary: Number(e.target.value) })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2" />
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      try {
                        const res = await apiFetch<any>("/api/onboarding/magic-link", { method: "POST", body: JSON.stringify(mlForm) });
                        setCreatedLink(res);
                        showToast("Đã sinh Magic Link thành công!");
                      } catch (e: unknown) {
                        showToast(e instanceof Error ? e.message : "Lỗi tạo link");
                      }
                    }}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 rounded-xl text-xs cursor-pointer transition"
                  >
                    Tạo Liên kết Bảo mật & Gửi Email
                  </button>

                  {createdLink && (
                    <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs space-y-2.5">
                      <p className="text-blue-900 font-medium">{createdLink.email_status.note}</p>
                      <input readOnly value={createdLink.magic_link} className="w-full bg-white border border-blue-200 rounded-lg px-2.5 py-1.5 text-xs font-mono" />
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(createdLink.magic_link);
                            showToast("Đã Copy Magic Link!");
                          }}
                          className="flex-1 bg-slate-900 text-white py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" /> Copy link
                        </button>
                        <a
                          href={createdLink.magic_link}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 bg-blue-600 text-white py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Mở thử
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className={`${user.role === "hr_admin" ? "lg:col-span-8" : "lg:col-span-12"} space-y-4`}>
                {approvedOnboardResult && (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs space-y-1.5 shadow-sm">
                    <div className="font-bold text-emerald-900 text-sm flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Đã tiếp nhận & Cấp phát tự động hoàn tất!
                      </span>
                      <button onClick={() => setApprovedOnboardResult(null)} className="text-emerald-700 hover:underline">Đóng</button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-slate-800">
                      <div>Mã nhân viên: <b>{approvedOnboardResult.employee_code}</b></div>
                      <div>Hợp đồng thử việc: <b>{approvedOnboardResult.contract_code}</b></div>
                      <div>Email đăng nhập: <b>{approvedOnboardResult.account_email}</b></div>
                    </div>
                    {approvedOnboardResult.temporary_password && (
                      <div className="text-slate-700 pt-1">
                        Mật khẩu khởi tạo cấp cho nhân viên:{" "}
                        <code className="bg-white px-2 py-0.5 rounded border font-bold text-slate-900">
                          {approvedOnboardResult.temporary_password}
                        </code>{" "}
                        <span className="text-slate-500">
                          ({approvedOnboardResult.email_status?.sent ? "Đã tự động gửi qua Email" : "Ảnh CCCD gốc đã được xóa bảo mật"})
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                  <div>
                    <h2 className="font-bold text-sm text-slate-800">Danh sách Hồ sơ Ứng viên Chờ Tiếp nhận</h2>
                    <p className="text-xs text-slate-500">Nhân sự mới tự xác nhận thông tin → HR kiểm tra tài liệu đính kèm và duyệt tự sinh Hợp đồng thử việc + Tài khoản</p>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {submissions.map((s) => (
                    <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900">{s.full_name}</span>
                          <span className="text-xs font-mono text-slate-500">CCCD: {s.national_id}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                            {EXTRACTION_SOURCE_LABELS[s.extraction_source] || s.extraction_source}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {s.email} • {s.phone || "Chưa có SĐT"} • {s.department_name} • {s.position_title}
                        </div>
                        {s.reject_reason && (
                          <div className="text-xs text-red-600 italic">Lý do từ chối: {s.reject_reason}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {s.has_attachment && (user.role === "hr_admin" || user.role === "director") && (
                          <button
                            onClick={async () => {
                              try {
                                const att = await apiFetch<any>(`/api/onboarding/submissions/${s.id}/attachment`);
                                setViewingAttachment({
                                  filename: att.attachment_filename || "Tai_lieu_ung_vien",
                                  mime: att.attachment_mime || "image/jpeg",
                                  dataB64: att.attachment_data_b64,
                                });
                              } catch (e: unknown) {
                                showToast(e instanceof Error ? e.message : "Không tải được tệp đính kèm");
                              }
                            }}
                            className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer transition"
                          >
                            <Eye className="w-3.5 h-3.5" /> Xem hồ sơ gốc
                          </button>
                        )}

                        {s.status === "pending" && user.role === "hr_admin" ? (
                          <>
                            <button
                              onClick={async () => {
                                try {
                                  const r = await apiFetch<any>(`/api/onboarding/submissions/${s.id}/approve`, { method: "POST" });
                                  setApprovedOnboardResult(r);
                                  showToast(`Đã tiếp nhận ${r.employee_code} & tự phát hành ${r.contract_code}!`);
                                  await loadAll(user);
                                } catch (e: unknown) {
                                  showToast(e instanceof Error ? e.message : "Lỗi duyệt");
                                }
                              }}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl cursor-pointer transition"
                            >
                              Duyệt tiếp nhận
                            </button>
                            <button
                              onClick={() => setRejectSubTargetId(s.id)}
                              className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer transition"
                            >
                              Từ chối
                            </button>
                          </>
                        ) : (
                          <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                            s.status === "approved"
                              ? "bg-emerald-100 text-emerald-700"
                              : s.status === "rejected"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-700"
                          }`}>
                            {STATUS_LABELS[s.status] || s.status}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: EMPLOYEES DIRECTORY + 360 PROFILE */}
          {tab === "employees" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden h-fit">
                <div className="p-4 border-b border-slate-200 space-y-2.5 bg-slate-50">
                  <div className="font-bold text-sm text-slate-800">Danh bạ Nhân sự ({filteredEmployees.length})</div>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Tìm mã NV hoặc họ tên..."
                      className="w-full bg-white border border-slate-300 rounded-xl pl-9 pr-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-white border border-slate-300 rounded-lg px-2 py-1">
                      <option value="all">Tất cả trạng thái</option>
                      <option value="probation">Thử việc</option>
                      <option value="active">Chính thức</option>
                      <option value="resigned">Đã nghỉ</option>
                    </select>
                    <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="bg-white border border-slate-300 rounded-lg px-2 py-1">
                      <option value="all">Tất cả phòng ban</option>
                      {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
                    </select>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 max-h-[650px] overflow-y-auto">
                  {filteredEmployees.map((e) => (
                    <button
                      key={e.id}
                      onClick={() => selectEmployee(e.id)}
                      className={`w-full text-left p-3.5 hover:bg-blue-50/70 transition cursor-pointer ${
                        selectedEmpId === e.id ? "bg-blue-50 border-l-4 border-blue-600" : ""
                      }`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 truncate">{e.employee_code} — {e.full_name}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${
                          e.current_status === "active" ? "bg-emerald-100 text-emerald-700" :
                          e.current_status === "probation" ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-700"
                        }`}>
                          {EMP_STATUS_LABELS[e.current_status] || e.current_status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 truncate">{e.department_name} • {e.position_title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono">CCCD: {e.national_id_display}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-8">
                {!empDetail ? (
                  <div className="bg-white p-14 rounded-2xl border border-slate-200 text-center text-slate-400">
                    <Users className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <p className="text-sm font-medium">Chọn một nhân sự bên trái để mở Hồ sơ 360°</p>
                  </div>
                ) : (
                  <EmployeeProfile360
                    user={user}
                    meta={meta}
                    empDetail={empDetail}
                    timelineData={timelineData}
                    asOfDate={asOfDate}
                    onChangeAsOf={setAsOfDate}
                    onRefreshEmployee={selectEmployee}
                    onRefreshAll={() => loadAll(user)}
                    showToast={showToast}
                  />
                )}
              </div>
            </div>
          )}

          {/* TAB 4: APPROVAL QUEUE */}
          {tab === "approvals" && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="font-bold text-sm text-slate-800">Hàng chờ Phê duyệt Quyết định Nhân sự</h2>
                  <p className="text-xs text-slate-500">Tuân thủ nguyên tắc tách nhiệm vụ: Người duyệt ≠ Người tạo ≠ Đối tượng quyết định</p>
                </div>
                <div className="flex gap-2 text-xs">
                  <button onClick={() => setApprovalFilter("pending")}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${approvalFilter === "pending" ? "bg-slate-900 text-white" : "bg-white border text-slate-600"}`}>
                    Chờ duyệt ({pendingApprovalsCount})
                  </button>
                  <button onClick={() => setApprovalFilter("all")}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${approvalFilter === "all" ? "bg-slate-900 text-white" : "bg-white border text-slate-600"}`}>
                    Tất cả ({approvals.length})
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {approvals
                  .filter((a) => approvalFilter === "all" || a.status === "pending")
                  .map((a) => {
                    const isSelfCreated = a.created_by === user.id;
                    const isTargetSelf = user.employee_id && a.target_employee_id === user.employee_id;
                    const roleMismatch = a.required_approver_role === "director" && user.role !== "director";
                    const canApprove = (user.role === "dept_manager" || user.role === "director") && !isSelfCreated && !isTargetSelf && !roleMismatch;
                    const formattedFields = formatApprovalPayload(a.payload_json, meta.departments, meta.positions);

                    return (
                      <div key={a.id} className="p-5 flex flex-wrap justify-between items-start gap-4 hover:bg-slate-50">
                        <div className="space-y-2.5 flex-1 min-w-[280px] max-w-3xl">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-600 text-white">
                              {REQUEST_TYPE_LABELS[a.request_type] || a.request_type}
                            </span>
                            <span className="font-bold text-slate-900">{a.employee_code} — {a.employee_name}</span>
                            <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 font-semibold">
                              Cấp phê duyệt: {ROLE_LABELS[a.required_approver_role] || a.required_approver_role}
                            </span>
                            <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                              a.status === "approved" ? "bg-emerald-100 text-emerald-700" : a.status === "rejected" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"
                            }`}>
                              {STATUS_LABELS[a.status] || a.status}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">
                            Người lập đề xuất: <b>{a.created_by_name}</b> • Thời gian gửi: {new Date(a.created_at).toLocaleString("vi-VN")}
                            {a.approved_by_name && <> • Người xử lý: <b>{a.approved_by_name}</b></>}
                          </div>

                          {/* Hiển thị chi tiết đẹp mắt chuẩn doanh nghiệp thay cho JSON thô */}
                          {formattedFields.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 bg-slate-50/80 border border-slate-200 p-3.5 rounded-xl text-xs">
                              {formattedFields.map((item, idx) => (
                                <div
                                  key={idx}
                                  className={`bg-white p-2.5 rounded-lg border border-slate-200/60 shadow-xs ${
                                    item.label.includes("Lý do") ? "sm:col-span-2 md:col-span-3 bg-amber-50/40 border-amber-200/60" : ""
                                  }`}
                                >
                                  <span className="text-slate-400 block text-[11px] font-medium">{item.label}</span>
                                  <span className="font-bold text-slate-800 mt-0.5 block">{item.value}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500 italic bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                              Không có trường dữ liệu bổ sung
                            </div>
                          )}

                          {a.reject_reason && (
                            <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                              <b>Lý do từ chối:</b> {a.reject_reason}
                            </div>
                          )}
                        </div>

                        {a.status === "pending" && (user.role === "dept_manager" || user.role === "director") && (
                          <div className="flex flex-col items-end gap-2">
                            <div className="flex gap-2">
                              <button
                                disabled={!canApprove}
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/approvals/${a.id}/decide`, { method: "POST", body: JSON.stringify({ decision: "approved" }) });
                                    showToast("Đã phê duyệt thành công!");
                                    await loadAll(user);
                                  } catch (e: unknown) {
                                    showToast(e instanceof Error ? e.message : "Không thể duyệt");
                                  }
                                }}
                                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Phê duyệt
                              </button>
                              <button
                                disabled={!canApprove}
                                onClick={() => setRejectTargetId(a.id)}
                                className="bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Từ chối
                              </button>
                            </div>
                            {!canApprove && (
                              <span className="text-[11px] text-red-600 font-medium">
                                {roleMismatch ? "Yêu cầu thẩm quyền Ban Giám đốc" : "Bị khóa theo quy tắc tách nhiệm vụ"}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                {approvals.filter((a) => approvalFilter === "all" || a.status === "pending").length === 0 && (
                  <div className="p-10 text-center text-slate-400 text-sm">Không có yêu cầu nào trong hàng chờ.</div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: THƯ VIỆN PHÁP LÝ & SỔ QUẢN LÝ LAO ĐỘNG (NGHỊ ĐỊNH 145/2020) */}
          {tab === "legal_book" && (
            <div className="space-y-6">
              {/* Phần 1: Sổ quản lý lao động & Báo cáo biến động Mẫu 01/PLI (Điều 3 & Điều 4 NĐ 145/2020/NĐ-CP) */}
              {laborBook && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-sm text-slate-900">
                        Sổ Quản lý Lao động Điện tử (Điều 3 NĐ 145/2020/NĐ-CP) & Báo cáo Biến động Mẫu 01/PLI (Điều 4)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Phục vụ xuất trình cơ quan quản lý lao động và báo cáo định kỳ 6 tháng (trước 05/6) & hằng năm (trước 05/12)
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        const headers = [
                          "Mã NV", "Họ và tên", "Giới tính", "Ngày sinh", "Số CCCD", "Phòng ban",
                          "Vị trí", "Trình độ yêu cầu", "Ngày vào làm", "Số HĐ", "Loại HĐ",
                          "Mức lương hiện tại", "Trạng thái", "Ngày nghỉ việc",
                        ];
                        const csvRows = [
                          headers.join(","),
                          ...laborBook.records.map((r: any) =>
                            [
                              r.employee_code, `"${r.full_name}"`, r.gender || "", r.dob || "",
                              `"${r.national_id_display}"`, `"${r.department_name || ""}"`,
                              `"${r.position_title || ""}"`, `"${EDU_LEVEL_LABELS[r.required_education_level] || r.required_education_level || ""}"`,
                              r.hire_date || "", r.contract_code || "", `"${CONTRACT_TYPE_LABELS[r.contract_type] || r.contract_type || ""}"`,
                              `"${r.current_salary_display}"`, `"${EMP_STATUS_LABELS[r.current_status] || r.current_status || ""}"`, r.leave_date || "",
                            ].join(",")
                          ),
                        ];
                        const blob = new Blob(["\uFEFF" + csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `So_Quan_Ly_Lao_Dong_ND145_${new Date().toISOString().slice(0, 10)}.csv`;
                        a.click();
                        URL.revokeObjectURL(url);
                        showToast("Đã xuất Sổ Quản lý Lao động (.CSV mở bằng Excel)!");
                      }}
                      className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2 rounded-xl cursor-pointer transition"
                    >
                      <FileDown className="w-4 h-4" /> Xuất Sổ Quản lý Lao động (.CSV / Excel)
                    </button>
                  </div>

                  {/* Thẻ thống kê Mẫu 01/PLI */}
                  <div className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white border-b border-slate-100 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-slate-500">Tổng số lao động</div>
                      <div className="text-xl font-extrabold text-slate-900 mt-0.5">
                        {laborBook.summary_01_pli.total_employees} <span className="text-xs font-normal text-slate-500">(Nữ: {laborBook.summary_01_pli.female_count})</span>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                      <div className="text-blue-700">HĐ Không xác định thời hạn</div>
                      <div className="text-xl font-extrabold text-blue-900 mt-0.5">{laborBook.summary_01_pli.indefinite_contracts}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-teal-50 border border-teal-200">
                      <div className="text-teal-700">HĐ Xác định thời hạn (≤36 tháng)</div>
                      <div className="text-xl font-extrabold text-teal-900 mt-0.5">{laborBook.summary_01_pli.fixed_term_contracts}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                      <div className="text-amber-800">Thử việc / Đã nghỉ việc</div>
                      <div className="text-xl font-extrabold text-amber-900 mt-0.5">
                        {laborBook.summary_01_pli.probation} TV • {laborBook.summary_01_pli.resigned} Nghỉ
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-80">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
                        <tr>
                          <th className="p-3 text-left">Mã NV</th>
                          <th className="p-3 text-left">Họ tên (Giới tính)</th>
                          <th className="p-3 text-left">Số CCCD</th>
                          <th className="p-3 text-left">Vị trí / Trình độ</th>
                          <th className="p-3 text-left">Ngày vào làm</th>
                          <th className="p-3 text-left">Hợp đồng hiện tại</th>
                          <th className="p-3 text-left">Mức lương</th>
                          <th className="p-3 text-left">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {laborBook.records.map((r: any) => (
                          <tr key={r.id} className="hover:bg-slate-50">
                            <td className="p-3 font-mono font-bold">{r.employee_code}</td>
                            <td className="p-3 font-semibold">{r.full_name} ({r.gender})</td>
                            <td className="p-3 font-mono">{r.national_id_display}</td>
                            <td className="p-3">{r.position_title} <span className="text-slate-400">({EDU_LEVEL_LABELS[r.required_education_level] || r.required_education_level})</span></td>
                            <td className="p-3">{r.hire_date}</td>
                            <td className="p-3">{r.contract_code} ({CONTRACT_TYPE_LABELS[r.contract_type] || r.contract_type})</td>
                            <td className="p-3 font-semibold">{r.current_salary_display}</td>
                            <td className="p-3">{EMP_STATUS_LABELS[r.current_status] || r.current_status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Phần 2: Thư viện Căn cứ Pháp lý (Rulebook Citations) */}
              {rulebook && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-slate-900">Thư viện Căn cứ Pháp lý Hệ thống (Phiên bản {rulebook.version})</h2>
                      <p className="text-xs text-slate-500">
                        Toàn bộ quy tắc kiểm tra hợp đồng & nghỉ việc đều đối chiếu từ văn bản quy phạm pháp luật có số hiệu và nguồn tra cứu chính thống
                      </p>
                    </div>
                    <span className="text-xs px-3 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold">
                      {rulebook.review_note}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(rulebook.citations || []).map((c: any) => (
                      <div key={c.rule_id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2 flex flex-col justify-between">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-sm text-slate-900">{c.article}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-mono font-bold shrink-0">
                              {c.document_number}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-600">
                            {c.document_name} • Cơ quan ban hành: {c.issued_by} (Hiệu lực: {c.effective_date})
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed bg-white p-2.5 rounded-lg border border-slate-200 italic">
                            “{c.summary_quote}”
                          </p>
                        </div>
                        <div className="pt-2 flex items-center justify-between text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium">
                            {c.verification_status}
                          </span>
                          {c.source_url && (
                            <a href={c.source_url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-bold">
                              Văn bản gốc (vbpl.vn) ↗
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: AUDIT LOG (THEO PHẠM VI PHÂN QUYỀN) */}
          {tab === "audit" && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <h2 className="font-bold text-sm text-slate-800">
                  Nhật ký Kiểm toán Hệ thống Bất biến (Chống sửa xóa ở tầng Cơ sở dữ liệu)
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="p-3 text-left">Mã số</th>
                      <th className="p-3 text-left">Thời gian ghi nhận</th>
                      <th className="p-3 text-left">Vai trò thực hiện</th>
                      <th className="p-3 text-left">Nghiệp vụ thực hiện</th>
                      <th className="p-3 text-left">Phân loại</th>
                      <th className="p-3 text-left">Nội dung chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono text-slate-500">#{l.id}</td>
                        <td className="p-3 whitespace-nowrap">{new Date(l.created_at).toLocaleString("vi-VN")}</td>
                        <td className="p-3 font-semibold text-slate-700">{ROLE_LABELS[l.actor_role] || l.actor_role}</td>
                        <td className="p-3 font-bold text-blue-700">{AUDIT_ACTION_LABELS[l.action] || l.action}</td>
                        <td className="p-3 text-slate-600">{ENTITY_TYPE_LABELS[l.entity_type] || l.entity_type}</td>
                        <td className="p-3 text-slate-700 max-w-md">{formatAuditDetails(l.details_json)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: QUẢN TRỊ TÀI KHOẢN & CẤU HÌNH HỆ THỐNG (PRODUCTION) */}
          {tab === "admin" && (user.role === "hr_admin" || user.role === "director") && (
            <SystemAdminPanel
              user={user}
              meta={meta}
              employees={employees}
              onRefreshAll={() => loadAll(user)}
              showToast={showToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
