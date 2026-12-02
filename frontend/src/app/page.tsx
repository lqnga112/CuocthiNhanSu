"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiFetch, AuthUser, clearAuthSession, DEMO_MODE, PUBLIC_REGISTRATION_ENABLED,
  getTimeWarpDays, setAuthSession, setTimeWarpDays,
} from "@/lib/api";
import LoginScreen from "@/components/LoginScreen";
import EmployeeProfile360 from "@/components/EmployeeProfile360";
import SystemAdminPanel from "@/components/SystemAdminPanel";
import ThemeToggle from "@/components/ThemeToggle";
import AnalyticsCharts from "@/components/AnalyticsCharts";
import MoneyInput from "@/components/MoneyInput";
import LegalWatchdogPanel from "@/components/LegalWatchdogPanel";
import {
  AUDIT_ACTION_LABELS, CONTRACT_TYPE_LABELS, EDU_LEVEL_LABELS, EMP_STATUS_LABELS,
  ENTITY_TYPE_LABELS, EXTRACTION_SOURCE_LABELS, formatApprovalPayload,
  formatAuditDetails, formatVND, REQUEST_TYPE_LABELS, ROLE_LABELS, STATUS_LABELS,
} from "@/lib/labels";
import {
  AlertTriangle, Bell, BookOpen, CheckCircle2, Clock, Copy, Eye, ExternalLink, FileDown, KeyRound,
  LogOut, Search, Settings, ShieldAlert, Sparkles, UserCheck, UserPlus, Users, X, XCircle,
} from "lucide-react";

interface MetaData {
  departments: { id: string; code: string; name: string }[];
  positions: { id: string; code: string; title: string; department_id?: string | null; required_education_level: string; is_management_role: boolean }[];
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
  const [viewingAttachment, setViewingAttachment] = useState<{
    submission: any;
    items: { label: string; filename: string; mime: string; dataB64: string }[];
    activeIdx: number;
  } | null>(null);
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
  const [approvalSearch, setApprovalSearch] = useState("");
  const [approvalTypeFilter, setApprovalTypeFilter] = useState("all");
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [approvalSalaryConfirm, setApprovalSalaryConfirm] = useState<Record<string, boolean>>({});
  const [approvalFeedbackTarget, setApprovalFeedbackTarget] = useState<any | null>(null);
  const [approvalFeedbackNote, setApprovalFeedbackNote] = useState("");

  // Audit Logs, Notifications, Legal Rulebook & Labor Book (NĐ 145/2020)
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditSearch, setAuditSearch] = useState("");
  const [notifications, setNotifications] = useState<any[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [rulebook, setRulebook] = useState<any | null>(null);
  const [ruleSearch, setRuleSearch] = useState("");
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
        setMlForm((f) => {
          const deptId = f.target_department_id || m.departments[0].id;
          const deptPositions = m.positions.filter((p) => !p.department_id || p.department_id === deptId);
          return {
            ...f,
            target_department_id: deptId,
            target_position_id: f.target_position_id || deptPositions[0]?.id || m.positions[0]?.id || "",
          };
        });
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
      setAuthError("Phiên đăng nhập đã hết hiệu lực hoặc bị vô hiệu hóa. Vui lòng đăng nhập lại.");
    };
    window.addEventListener("tf-session-expired", onExpired);
    return () => window.removeEventListener("tf-session-expired", onExpired);
  }, []);

  useEffect(() => {
    setWarpDaysState(getTimeWarpDays());
    let active = true;
    apiFetch<AuthUser>("/api/auth/me")
      .then((current) => {
        if (!active) return;
        setUser(current);
        localStorage.setItem("tf_user", JSON.stringify(current));
        if (current.must_change_password) setPwdModalOpen(true);
        else void loadAll(current);
      })
      .catch(() => { if (active) clearAuthSession(); });
    if (DEMO_MODE) {
      apiFetch<{ enabled: boolean; accounts: any[] }>("/api/auth/demo-accounts")
        .then((d) => { if (d.enabled) setDemoAccounts(d.accounts); })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [loadAll]);

  async function applyAuthResult(res: { user: AuthUser }, toastMessage: string) {
    setAuthSession(res.user);
    setUser(res.user);
    setSelectedEmpId(null);
    setEmpDetail(null);
    if (res.user.must_change_password) {
      setPwdModalOpen(true);
      showToast("Vui lòng đổi mật khẩu tạm thời trước khi sử dụng hệ thống.");
      return;
    }
    await loadAll(res.user);
    showToast(toastMessage);
  }

  async function doLogin(email: string, password: string) {
    setAuthError(null);
    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      await applyAuthResult(res, `Đăng nhập thành công: ${res.user.full_name}`);
    } catch (e: unknown) {
      setAuthError(e instanceof Error ? e.message : "Đăng nhập thất bại");
    }
  }

  async function doRegister(fullName: string, email: string, password: string) {
    setAuthError(null);
    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ full_name: fullName, email, password, role: "employee" }),
      });
      await applyAuthResult(res, `Đăng ký thành công! Chào mừng ${res.user.full_name}`);
    } catch (e: unknown) {
      setAuthError(e instanceof Error ? e.message : "Đăng ký thất bại");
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

  const pendingApprovalsCount = approvals.filter((a) => a.status === "pending" || a.status === "feedback_requested").length;
  const pendingSubmissionsCount = submissions.filter((s) => s.status === "pending").length;
  const activeCount = employees.filter((e) => e.current_status === "active").length;
  const probationCount = employees.filter((e) => e.current_status === "probation").length;

  if (!user) {
    return (
      <LoginScreen
        demoAccounts={demoAccounts}
        publicRegistrationEnabled={PUBLIC_REGISTRATION_ENABLED}
        onLogin={doLogin}
        onRegister={doRegister}
        authError={authError}
      />
    );
  }

  const navItems = [
    { id: "alerts" as const, label: "Tổng quan", icon: Bell, badge: alerts ? alerts.expiring_soon.length + alerts.dieu_20_grace.length : 0 },
    { id: "onboarding" as const, label: "Tiếp nhận", icon: UserPlus, badge: pendingSubmissionsCount },
    { id: "employees" as const, label: "Nhân sự", icon: Users, badge: employees.length },
    { id: "approvals" as const, label: "Phê duyệt", icon: UserCheck, badge: pendingApprovalsCount },
    { id: "legal_book" as const, label: "Pháp lý", icon: BookOpen, badge: 0 },
    { id: "audit" as const, label: "Nhật ký", icon: ShieldAlert, badge: 0 },
    ...(user.role === "hr_admin" || user.role === "director"
      ? [{ id: "admin" as const, label: "Quản trị", icon: Settings, badge: 0 }]
      : []),
  ];

  const activeAlertRows =
    alertFilter === "expiring"
      ? alerts?.expiring_soon || []
      : alertFilter === "probation"
      ? alerts?.probation_due || []
      : alerts?.dieu_20_grace || [];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Persistent SaaS Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200/90 hidden md:flex flex-col shrink-0">
        <div className="h-14 px-5 border-b border-slate-200/80 flex items-center gap-3 group cursor-default">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white text-xs font-extrabold tracking-tight shadow-md shadow-blue-500/25 ring-1 ring-white/20 transition-transform duration-200 group-hover:scale-105">
            TF
          </div>
          <div className="min-w-0">
            <div className="font-bold text-[15px] leading-none tracking-tight brand-shimmer">
              TalentFlow
            </div>
            <div className="text-[11px] font-semibold tracking-wide text-blue-600 dark:text-sky-400 mt-1 truncate">
              GTS Việt Nam
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`group nav-sweep w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] transition-all duration-150 active:scale-[0.98] focus:outline-none cursor-pointer ${
                  active
                    ? "bg-slate-100 text-slate-900 font-semibold shadow-2xs"
                    : "text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span className="relative z-10 flex items-center gap-2.5 truncate transition-transform duration-200 group-hover:translate-x-1">
                  <item.icon className={`w-4 h-4 shrink-0 transition-colors duration-200 ${active ? "text-blue-600" : "text-slate-400 group-hover:text-blue-500"}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded-md font-semibold tabular-nums ${
                      active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200/80 space-y-2.5">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-200/80 text-blue-700 flex items-center justify-center text-xs font-bold shrink-0">
              {(user.full_name || "U").trim().charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 truncate">{user.full_name}</div>
              <div className="text-[11px] text-slate-500 truncate">{ROLE_LABELS[user.role] || user.role}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => {
                setPwdError(null);
                setPwdSuccess(null);
                setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
                setPwdModalOpen(true);
              }}
              className="group nav-sweep flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-blue-300 text-slate-700 text-xs font-medium transition-all duration-150 active:scale-95 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-slate-500 transition-transform duration-200 group-hover:scale-110 group-hover:text-blue-600" /> Mật khẩu
            </button>
            <button
              onClick={async () => {
                try { await apiFetch("/api/auth/logout", { method: "POST" }); }
                catch { /* Clear the local view even when the server is unavailable. */ }
                clearAuthSession();
                setUser(null);
              }}
              className="group nav-sweep flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-700 text-xs font-medium transition-all duration-150 active:scale-95 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-500 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-red-600" /> Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-semibold text-slate-900 text-base tracking-tight truncate">
              {navItems.find((n) => n.id === tab)?.label || "TalentFlow"}
            </h1>
            {alerts && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs bg-slate-50 text-slate-600 px-2.5 py-1 rounded-md border border-slate-200/80">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Ngày nghiệp vụ:</span>
                <span className="font-semibold text-slate-800 tabular-nums">{alerts.system_date}</span>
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

            {/* Chuyển chế độ Sáng / Tối */}
            <ThemeToggle />

            {/* Chuông Thông báo (Notifications Bell) */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                className="group relative p-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 hover:border-blue-300 text-slate-700 cursor-pointer transition-all duration-150 active:scale-95"
                title="Thông báo hệ thống"
              >
                <Bell className="w-4 h-4 transition-transform duration-200 group-hover:rotate-12 group-hover:text-blue-600" />
              </button>
              {notifications.filter((n) => !n.is_read).length > 0 && (
                <span className="pointer-events-none absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs ring-2 ring-white">
                  {notifications.filter((n) => !n.is_read).length}
                </span>
              )}
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden animate-scale-in origin-top-right">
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
          <div className="fixed bottom-5 right-5 z-[100] bg-slate-900 text-white text-sm px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-2 animate-slide-in-right">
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
                if (pwdForm.new_password.trim().length < 6) {
                  setPwdError("Mật khẩu mới phải có ít nhất 6 ký tự.");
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
                  const res = await apiFetch<{ message: string; user: AuthUser }>("/api/auth/change-password", {
                    method: "POST",
                    body: JSON.stringify({
                      current_password: pwdForm.current_password,
                      new_password: pwdForm.new_password,
                    }),
                  });
                  setAuthSession(res.user);
                  setUser(res.user);
                  setPwdSuccess(res.message || "Đã đổi mật khẩu đăng nhập thành công!");
                  setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
                  showToast("Đã đổi mật khẩu đăng nhập thành công!");
                  if (user.must_change_password && res.user) {
                    setPwdModalOpen(false);
                    await loadAll(res.user);
                  }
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
                  <KeyRound className="w-4 h-4 text-blue-600" /> {user.must_change_password ? "Bắt buộc đổi mật khẩu lần đầu" : "Đổi mật khẩu cá nhân"}
                </h3>
                {!user.must_change_password && (
                  <button
                    type="button"
                    onClick={() => setPwdModalOpen(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>

              {user.must_change_password && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
                  Tài khoản đang sử dụng mật khẩu tạm thời. Bạn cần đổi sang mật khẩu mới trước khi sử dụng các chức năng khác.
                </div>
              )}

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

        {/* Onboarding Full Profile & Attachment Preview Modal */}
        {viewingAttachment && (() => {
          const sub = viewingAttachment.submission;
          const curDoc = viewingAttachment.items[viewingAttachment.activeIdx] || null;
          let previewSrc = curDoc ? curDoc.dataB64 : "";
          if (curDoc && !curDoc.mime.startsWith("image/") && curDoc.dataB64.includes("base64,")) {
            try {
              const b64 = curDoc.dataB64.split("base64,")[1];
              const bin = atob(b64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              const blob = new Blob([bytes], { type: curDoc.mime || "application/pdf" });
              previewSrc = URL.createObjectURL(blob);
            } catch {
              previewSrc = curDoc.dataB64;
            }
          }
          const infoFields: { label: string; value: string; wide?: boolean }[] = sub
            ? [
                { label: "Họ và tên", value: sub.full_name || "Chưa cung cấp" },
                { label: "Số CCCD", value: sub.national_id || "Chưa cung cấp" },
                { label: "Ngày sinh", value: sub.dob || "Chưa cung cấp" },
                { label: "Giới tính", value: sub.gender || "Chưa cung cấp" },
                { label: "Ngày cấp CCCD", value: sub.issue_date || "Chưa cung cấp" },
                { label: "Có giá trị đến", value: sub.id_expiry_date || "Chưa cung cấp" },
                { label: "Email", value: sub.email || "Chưa cung cấp" },
                { label: "Số điện thoại", value: sub.phone || "Chưa cung cấp" },
                { label: "Trình độ học vấn", value: sub.education || "Chưa cung cấp" },
                { label: "Tài khoản ngân hàng", value: sub.bank_account || "Chưa cung cấp" },
                { label: "Phòng ban tiếp nhận", value: sub.department_name || "Chưa xác định" },
                { label: "Vị trí công tác", value: sub.position_title || "Chưa xác định" },
                { label: "Mức lương đề xuất", value: sub.proposed_salary ? formatVND(sub.proposed_salary) : "Chưa xác định" },
                { label: "Nguồn trích xuất", value: EXTRACTION_SOURCE_LABELS[sub.extraction_source] || sub.extraction_source || "—" },
                { label: "Quê quán", value: sub.hometown || "Chưa cung cấp", wide: true },
                { label: "Địa chỉ thường trú", value: sub.permanent_address || "Chưa cung cấp", wide: true },
              ]
            : [];

          return (
            <div
              onClick={() => setViewingAttachment(null)}
              className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
              >
                <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">
                      Chi tiết Hồ sơ Ứng viên: {sub?.full_name || "Ứng viên"}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {sub?.employee_confirmed_at
                        ? `Ứng viên xác nhận lúc ${new Date(sub.employee_confirmed_at).toLocaleString("vi-VN")}`
                        : "Hồ sơ tiếp nhận Onboarding"}
                    </div>
                  </div>
                  <button onClick={() => setViewingAttachment(null)} className="text-slate-300 hover:text-white cursor-pointer p-1">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-5 overflow-y-auto space-y-5 flex-1">
                  {/* PHẦN 1: TOÀN BỘ THÔNG TIN ỨNG VIÊN ĐÃ NỘP */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      1. Toàn bộ Thông tin Cá nhân &amp; Tiếp nhận
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
                      {infoFields.map((f, idx) => (
                        <div
                          key={idx}
                          className={`p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 ${f.wide ? "sm:col-span-2 md:col-span-3" : ""}`}
                        >
                          <div className="text-[11px] text-slate-400 font-medium">{f.label}</div>
                          <div className="font-semibold text-slate-900 mt-0.5 break-words">{f.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* PHẦN 2: TOÀN BỘ TÀI LIỆU ĐÍNH KÈM (CCCD + HỒ SƠ BỔ SUNG) */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        2. Tài liệu Đính kèm ({viewingAttachment.items.length} tệp)
                      </div>
                      {curDoc && (
                        <a
                          href={previewSrc}
                          download={curDoc.filename}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200"
                        >
                          Mở / Tải tệp ({curDoc.filename})
                        </a>
                      )}
                    </div>

                    {viewingAttachment.items.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500 text-center">
                        {sub?.status === "pending"
                          ? "Ứng viên chưa đính kèm tệp ảnh/PDF nào."
                          : "Tệp ảnh CCCD gốc đã được tự động xóa vĩnh viễn sau khi phê duyệt/từ chối theo Luật BVDLCN 91/2025/QH15."}
                      </div>
                    ) : (
                      <>
                        {viewingAttachment.items.length > 1 && (
                          <div className="flex flex-wrap gap-1.5">
                            {viewingAttachment.items.map((it, idx) => (
                              <button
                                key={idx}
                                onClick={() => setViewingAttachment({ ...viewingAttachment, activeIdx: idx })}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                                  idx === viewingAttachment.activeIdx
                                    ? "bg-slate-900 text-white"
                                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                                }`}
                              >
                                {it.label}
                              </button>
                            ))}
                          </div>
                        )}
                        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
                          Bảo mật Luật BVDLCN 91/2025/QH15: Tệp ảnh gốc này chỉ lưu tạm phục vụ đối chiếu và sẽ tự động xóa vĩnh viễn ngay khi HR bấm Duyệt hoặc Từ chối.
                        </p>
                        {curDoc && (
                          <div className="border rounded-xl overflow-hidden bg-slate-100 max-h-[55vh] flex items-center justify-center p-2">
                            {curDoc.mime.startsWith("image/") ? (
                              <img src={previewSrc} alt={curDoc.filename} className="max-h-[50vh] object-contain" />
                            ) : (
                              <iframe key={curDoc.filename + viewingAttachment.activeIdx} src={previewSrc} title={curDoc.filename} className="w-full h-[50vh]" />
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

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

        {approvalFeedbackTarget && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <h3 className="font-bold text-slate-900">Báo sai thông tin Hợp đồng (Feedback ngược HR)</h3>
              <p className="text-xs text-slate-600">
                Gửi phản hồi ngược về Phòng Nhân sự (HR) để chỉnh sửa thông tin / mức lương trước khi trình Ban Giám đốc.
              </p>
              <textarea
                rows={3}
                value={approvalFeedbackNote}
                onChange={(e) => setApprovalFeedbackNote(e.target.value)}
                placeholder="Ghi rõ thông tin bị sai (bắt buộc)..."
                className="w-full border border-slate-300 rounded-xl p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { setApprovalFeedbackTarget(null); setApprovalFeedbackNote(""); }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  onClick={async () => {
                    if (!approvalFeedbackNote.trim()) return showToast("Vui lòng nhập nội dung phản hồi!");
                    try {
                      const res = await apiFetch<any>(`/api/contracts/${approvalFeedbackTarget.target_entity_id}/confirm-review`, {
                        method: "POST",
                        body: JSON.stringify({ action: "feedback", feedback_note: approvalFeedbackNote.trim() }),
                      });
                      setApprovalFeedbackTarget(null);
                      setApprovalFeedbackNote("");
                      showToast(res?.message || "Đã gửi phản hồi ngược về HR!");
                      await loadAll(user);
                    } catch (e: unknown) {
                      showToast(e instanceof Error ? e.message : "Lỗi gửi phản hồi");
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Gửi phản hồi ngược về HR
                </button>
              </div>
            </div>
          </div>
        )}

        <main key={tab} className="flex-1 px-6 py-5 max-w-[1680px] w-full mx-auto space-y-6 animate-fade-up">
          {/* TAB 1: DASHBOARD & ALERTS */}
          {tab === "alerts" && alerts && (
            <div className="space-y-6">
              {/* 4 KPI Stat Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: "Nhân sự chính thức",
                    val: activeCount,
                    sub: "Đang hoạt động • Bấm để xem",
                    icon: Users,
                    iconStyle: "bg-emerald-50 text-emerald-600 border-emerald-200/70",
                    onClick: () => {
                      setStatusFilter("active");
                      setTab("employees");
                    },
                  },
                  {
                    label: "Đang thử việc",
                    val: probationCount,
                    sub: "Theo dõi Điều 25 • Bấm để xem",
                    icon: Clock,
                    iconStyle: "bg-amber-50 text-amber-600 border-amber-200/70",
                    onClick: () => {
                      setStatusFilter("probation");
                      setTab("employees");
                    },
                  },
                  {
                    label: "HĐ sắp hết hạn",
                    val: alerts.expiring_soon.length,
                    sub: `Trong ${horizonDays} ngày tới • Bấm để xem`,
                    icon: AlertTriangle,
                    iconStyle: "bg-rose-50 text-rose-600 border-rose-200/70",
                    onClick: () => {
                      setAlertFilter("expiring");
                      document.getElementById("dashboard-alerts-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    },
                  },
                  {
                    label: "Chờ phê duyệt",
                    val: pendingApprovalsCount,
                    sub: "Hàng chờ quyết định • Bấm để xem",
                    icon: UserCheck,
                    iconStyle: "bg-blue-50 text-blue-600 border-blue-200/70",
                    onClick: () => setTab("approvals"),
                  },
                ].map((kpi, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={kpi.onClick}
                    className={`group text-left bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs hover:border-blue-300 hover:shadow-md cursor-pointer card-interactive animate-fade-up stagger-${i + 1} flex items-start justify-between gap-4 transition`}
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-500 group-hover:text-blue-700 transition-colors">{kpi.label}</div>
                      <div className="text-2xl font-semibold tracking-tight text-slate-900 mt-1.5 tabular-nums">
                        {kpi.val}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">{kpi.sub}</div>
                    </div>
                    <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${kpi.iconStyle}`}>
                      <kpi.icon className="w-5 h-5" />
                    </div>
                  </button>
                ))}
              </div>

              {/* Biểu đồ thống kê HR Analytics */}
              <AnalyticsCharts employees={employees} laborSummary={laborBook?.summary_01_pli} />

              {/* Segmented Alert Table */}
              <div id="dashboard-alerts-section" className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden scroll-mt-6">
                <div className="px-5 py-3.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/80">
                    {[
                      { id: "expiring" as const, label: `Sắp hết hạn (${alerts.expiring_soon.length})` },
                      { id: "probation" as const, label: `Đánh giá thử việc (${alerts.probation_due.length})` },
                      { id: "dieu20" as const, label: `Quá hạn Điều 20 (${alerts.dieu_20_grace.length})` },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setAlertFilter(t.id)}
                        className={`nav-sweep px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-all duration-200 active:scale-95 focus:outline-none ${
                          alertFilter === t.id
                            ? "bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-xs font-semibold"
                            : "text-slate-600 hover:text-slate-900 hover:bg-white/60 dark:hover:bg-slate-800/60"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500 font-medium mr-1">Tầm nhìn:</span>
                    {[7, 14, 30, 60].map((d) => (
                      <button
                        key={d}
                        onClick={async () => {
                          setHorizonDays(d);
                          const al = await apiFetch<any>(`/api/alerts?horizon_days=${d}`);
                          setAlerts(al);
                        }}
                        className={`nav-sweep px-2.5 py-1 rounded-md font-medium cursor-pointer transition-all duration-200 active:scale-95 focus:outline-none tabular-nums ${
                          horizonDays === d
                            ? "bg-slate-900 dark:bg-blue-600 text-white shadow-xs"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {d} ngày
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4 text-left">Nhân sự</th>
                        <th className="py-3 px-4 text-left">Phòng ban</th>
                        <th className="py-3 px-4 text-left">Số HĐ</th>
                        <th className="py-3 px-4 text-left">Loại</th>
                        <th className="py-3 px-4 text-left">Ngày hết hạn</th>
                        <th className="py-3 px-4 text-center">Còn lại</th>
                        <th className="py-3 px-4 text-right">Hành động</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeAlertRows.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900">{a.full_name}</div>
                            <div className="text-xs text-slate-400 font-mono">{a.employee_code}</div>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">{a.department_name}</td>
                          <td className="py-3.5 px-4 font-mono text-xs text-slate-700">{a.contract_code}</td>
                          <td className="py-3.5 px-4 text-xs text-slate-700">{CONTRACT_TYPE_LABELS[a.contract_type] || a.contract_type}</td>
                          <td className="py-3.5 px-4 text-xs font-medium text-slate-700 tabular-nums">{a.valid_to}</td>
                          <td className="py-3.5 px-4 text-center">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                                a.days_remaining < 0
                                  ? "bg-purple-50 text-purple-700 border border-purple-200"
                                  : a.days_remaining <= 10
                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                  : "bg-amber-50 text-amber-800 border border-amber-200"
                              }`}
                            >
                              {a.days_remaining} ngày
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => {
                                setTab("employees");
                                selectEmployee(a.employee_id);
                              }}
                              className="text-xs bg-slate-900 hover:bg-slate-800 text-white font-medium px-3 py-1.5 rounded-lg cursor-pointer transition"
                            >
                              {alertFilter === "probation" ? "Đánh giá Thử việc" : "Mở Hồ sơ"}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {activeAlertRows.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-12 px-6 text-center">
                            <div className="inline-flex w-10 h-10 rounded-full bg-slate-100 text-slate-400 items-center justify-center mb-3">
                              <CheckCircle2 className="w-5 h-5" />
                            </div>
                            <div className="text-sm font-medium text-slate-700">Không có cảnh báo nào cần xử lý</div>
                            <div className="text-xs text-slate-400 mt-1">
                              Tất cả hợp đồng đều an toàn trong {horizonDays} ngày tới tính từ {alerts.system_date}.
                            </div>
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
              {(user.role === "hr_admin" || user.role === "director") && (
                <div className="lg:col-span-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs space-y-3.5 h-fit">
                  <h2 className="font-semibold text-sm text-slate-900">Tạo liên kết tiếp nhận</h2>
                  <p className="text-xs text-slate-500">Link bảo mật dùng 1 lần (24h) để ứng viên tự nộp hồ sơ.</p>
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Email nhân sự mới *</label>
                      <input placeholder="ungvien@gmail.com" value={mlForm.email} onChange={(e) => setMlForm({ ...mlForm, email: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Phòng ban dự kiến</label>
                      <select
                        value={mlForm.target_department_id}
                        onChange={(e) => {
                          const newDeptId = e.target.value;
                          const matching = meta.positions.filter((p) => !p.department_id || p.department_id === newDeptId);
                          setMlForm({
                            ...mlForm,
                            target_department_id: newDeptId,
                            target_position_id: matching[0]?.id || meta.positions[0]?.id || "",
                          });
                        }}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                      >
                        {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Vị trí công tác (theo phòng ban)</label>
                      <select
                        value={mlForm.target_position_id}
                        onChange={(e) => setMlForm({ ...mlForm, target_position_id: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                      >
                        {(meta.positions.some((p) => p.department_id === mlForm.target_department_id)
                          ? meta.positions.filter((p) => !p.department_id || p.department_id === mlForm.target_department_id)
                          : meta.positions
                        ).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Mức lương đề xuất (VNĐ)</label>
                      <MoneyInput
                        value={mlForm.proposed_salary}
                        onChange={(val) => setMlForm({ ...mlForm, proposed_salary: val })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                      />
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
                    className="w-full bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white font-semibold py-2.5 rounded-xl text-xs cursor-pointer transition-all duration-150 shadow-xs"
                  >
                    Tạo link & Gửi email
                  </button>

                  {createdLink && (
                    <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs space-y-2.5">
                      <p className="text-blue-900 font-medium">
                        {String(createdLink.email_status.note || "").replace(/backend\/\.env/gi, "cấu hình máy chủ email")}
                      </p>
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

              <div className={`${user.role === "hr_admin" || user.role === "director" ? "lg:col-span-8" : "lg:col-span-12"} space-y-4`}>
                {user.role !== "hr_admin" && user.role !== "director" && (
                  <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-800 flex items-center gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Chức năng <b>Khởi tạo Liên kết Tiếp nhận (Magic Link)</b> và <b>Duyệt hồ sơ</b> chỉ hiển thị với tài khoản{" "}
                      <b>Chuyên viên HR</b> hoặc <b>Ban Giám đốc</b>. Bạn có thể đăng xuất và đăng ký/đăng nhập với vai trò Chuyên viên HR để sử dụng.
                    </span>
                  </div>
                )}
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

                <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden">
                <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200/80 flex justify-between items-center">
                  <div>
                    <h2 className="font-semibold text-sm text-slate-900">Hồ sơ chờ tiếp nhận</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Ứng viên nộp hồ sơ → HR duyệt để tự sinh HĐ thử việc & tài khoản.</p>
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {submissions.map((s) => (
                    <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900">{s.full_name}</span>
                          <span className="text-xs font-mono text-slate-500">CCCD: {s.national_id}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                            {EXTRACTION_SOURCE_LABELS[s.extraction_source] || s.extraction_source}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {[s.email, s.phone || "Chưa có SĐT", s.department_name, s.position_title].filter(Boolean).join(" • ")}
                        </div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                          {s.dob && <span>NS: <b className="text-slate-700">{s.dob}</b></span>}
                          {s.gender && <span>GT: <b className="text-slate-700">{s.gender}</b></span>}
                          {s.education && <span>Học vấn: <b className="text-slate-700">{s.education}</b></span>}
                          {s.bank_account && <span>TKNH: <b className="text-slate-700">{s.bank_account}</b></span>}
                          {s.proposed_salary && <span>Lương đề xuất: <b className="text-emerald-700">{formatVND(s.proposed_salary)}</b></span>}
                        </div>
                        {s.permanent_address && (
                          <div className="text-[11px] text-slate-500">Thường trú: {s.permanent_address}</div>
                        )}
                        {Array.isArray(s.hr_documents_meta) && s.hr_documents_meta.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {s.hr_documents_meta.map((d: any, i: number) => (
                              <span key={i} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                ✓ {d.label}
                              </span>
                            ))}
                          </div>
                        )}
                        {s.reject_reason && (
                          <div className="text-xs text-red-600 italic">Lý do từ chối: {s.reject_reason}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {(user.role === "hr_admin" || user.role === "director") && (
                          <button
                            onClick={async () => {
                              const items: { label: string; filename: string; mime: string; dataB64: string }[] = [];
                              if (s.has_attachment) {
                                try {
                                  const att = await apiFetch<any>(`/api/onboarding/submissions/${s.id}/attachment`);
                                  if (att.attachment_data_b64) {
                                    items.push({
                                      label: "CCCD / Hồ sơ chính",
                                      filename: att.attachment_filename || "CCCD",
                                      mime: att.attachment_mime || "image/jpeg",
                                      dataB64: att.attachment_data_b64,
                                    });
                                  }
                                  if (Array.isArray(att.hr_documents)) {
                                    for (const d of att.hr_documents) {
                                      if (d?.data_b64) {
                                        items.push({
                                          label: d.label || d.doc_type,
                                          filename: d.filename || "Ho_so",
                                          mime: d.mime || "image/jpeg",
                                          dataB64: d.data_b64,
                                        });
                                      }
                                    }
                                  }
                                } catch {
                                  // Vẫn mở modal hiển thị đầy đủ thông tin hồ sơ dù tệp đã xóa hoặc chưa có
                                }
                              }
                              setViewingAttachment({ submission: s, items, activeIdx: 0 });
                            }}
                            className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer transition"
                          >
                            <Eye className="w-3.5 h-3.5" /> Xem hồ sơ &amp; tài liệu
                          </button>
                        )}

                        {s.status === "pending" && (user.role === "hr_admin" || user.role === "director") ? (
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
                              Duyệt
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
              <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden h-fit">
                <div className="p-4 border-b border-slate-200/80 space-y-2.5 bg-slate-50/80">
                  <div className="font-semibold text-sm text-slate-900">Danh bạ Nhân sự ({filteredEmployees.length})</div>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Tìm mã NV hoặc họ tên..."
                      className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 focus:outline-none focus:border-blue-500">
                      <option value="all">Tất cả trạng thái</option>
                      <option value="probation">Thử việc</option>
                      <option value="active">Chính thức</option>
                      <option value="resigned">Đã nghỉ</option>
                    </select>
                    <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 focus:outline-none focus:border-blue-500">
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
                      className={`w-full text-left p-3.5 hover:bg-slate-50 transition-all duration-150 cursor-pointer ${
                        selectedEmpId === e.id ? "bg-blue-50/70 border-l-2 border-blue-600" : ""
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
                      <div className="text-xs text-slate-600 mt-1 truncate">
                        {e.department_name} • {e.position_title} ({e.level_name})
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono">CCCD: {e.national_id_display}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-8">
                {!empDetail ? (
                  <div className="bg-white p-14 rounded-2xl border border-slate-200 text-center text-slate-400">
                    <Users className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                    <p className="text-sm font-medium">Chọn nhân sự bên trái để xem hồ sơ</p>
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
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden">
              <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="font-semibold text-sm text-slate-900">Phê duyệt quyết định</h2>
                  <p className="text-xs text-slate-500 mt-0.5">Nguyên tắc tách nhiệm vụ: Người duyệt ≠ Người tạo ≠ Đối tượng</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    <input
                      value={approvalSearch}
                      onChange={(e) => setApprovalSearch(e.target.value)}
                      placeholder="Tìm nhân viên..."
                      className="bg-white border border-slate-300 rounded-lg pl-8 pr-2.5 py-1.5 text-xs w-40 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <select
                    value={approvalTypeFilter}
                    onChange={(e) => setApprovalTypeFilter(e.target.value)}
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-blue-500"
                  >
                    <option value="all">Tất cả loại</option>
                    {Object.entries(REQUEST_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <div className="inline-flex gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                    <button onClick={() => setApprovalFilter("pending")}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer transition focus:outline-none ${approvalFilter === "pending" ? "bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-xs font-semibold" : "text-slate-600 hover:text-slate-900"}`}>
                      Chờ duyệt ({pendingApprovalsCount})
                    </button>
                    <button onClick={() => setApprovalFilter("all")}
                      className={`px-3 py-1 rounded-md font-medium cursor-pointer transition focus:outline-none ${approvalFilter === "all" ? "bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-xs font-semibold" : "text-slate-600 hover:text-slate-900"}`}>
                      Tất cả ({approvals.length})
                    </button>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {approvals
                  .filter((a) => {
                    const matchStatus = approvalFilter === "all" || a.status === "pending" || a.status === "feedback_requested";
                    const matchType = approvalTypeFilter === "all" || a.request_type === approvalTypeFilter;
                    const q = approvalSearch.trim().toLowerCase();
                    const matchSearch =
                      !q ||
                      (a.employee_name || "").toLowerCase().includes(q) ||
                      (a.employee_code || "").toLowerCase().includes(q);
                    return matchStatus && matchType && matchSearch;
                  })
                  .map((a) => {
                    const isSelfCreated = a.created_by === user.id;
                    const isTargetSelf = Boolean(user.employee_id && a.target_employee_id === user.employee_id);
                    const isEmpMgrStage = a.workflow_stage === "emp_mgr_confirm" || a.required_approver_role === "emp_and_manager";
                    const canConfirmAsEmp = isEmpMgrStage && a.status === "pending" && isTargetSelf && !a.employee_confirmed_at;
                    const canConfirmAsMgr = isEmpMgrStage && a.status === "pending" && user.role === "dept_manager" && !isTargetSelf && !a.manager_confirmed_at;
                    const roleMismatch =
                      (a.required_approver_role === "director" && user.role !== "director") ||
                      (a.required_approver_role === "hr_admin" && user.role !== "hr_admin") ||
                      (a.required_approver_role === "dept_manager" && user.role !== "dept_manager" && user.role !== "director");
                    const canApprove =
                      !isEmpMgrStage &&
                      (user.role === "dept_manager" || user.role === "director" || user.role === "hr_admin") &&
                      !isSelfCreated &&
                      !isTargetSelf &&
                      !roleMismatch;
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
                              Cấp hiện tại: {ROLE_LABELS[a.required_approver_role] || a.required_approver_role}
                            </span>
                            <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                              a.status === "approved"
                                ? "bg-emerald-100 text-emerald-700"
                                : a.status === "rejected"
                                ? "bg-red-100 text-red-700"
                                : a.status === "feedback_requested"
                                ? "bg-orange-100 text-orange-800"
                                : "bg-amber-100 text-amber-800"
                            }`}>
                              {STATUS_LABELS[a.status] || a.status}
                            </span>
                          </div>

                          {/* Stepper trực quan cho luồng Đề xuất lương 3 cấp (TP -> Giám đốc -> HR) */}
                          {a.request_type === "salary_proposal" && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                                ✓ 1. Trưởng phòng đề xuất ({a.created_by_name})
                              </span>
                              <span className="text-slate-400">→</span>
                              <span className={`px-2 py-0.5 rounded-full font-semibold ${
                                a.director_approved_at
                                  ? "bg-emerald-100 text-emerald-800"
                                  : a.workflow_stage === "director_approval" && a.status === "pending"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-slate-100 text-slate-500"
                              }`}>
                                {a.director_approved_at
                                  ? `✓ 2. Giám đốc đã duyệt (${a.director_approved_by_name || "GĐ"})`
                                  : "⏳ 2. Chờ Ban Giám đốc duyệt"}
                              </span>
                              <span className="text-slate-400">→</span>
                              <span className={`px-2 py-0.5 rounded-full font-semibold ${
                                a.hr_confirmed_at
                                  ? "bg-emerald-100 text-emerald-800"
                                  : a.workflow_stage === "hr_confirm" && a.status === "pending"
                                  ? "bg-blue-100 text-blue-900"
                                  : "bg-slate-100 text-slate-500"
                              }`}>
                                {a.hr_confirmed_at
                                  ? `✓ 3. HR đã đồng ý (${a.hr_confirmed_by_name || "HR"})`
                                  : a.workflow_stage === "hr_confirm"
                                  ? "⏳ 3. Chờ HR xác nhận & ban hành"
                                  : "3. Thả xuống HR đồng ý"}
                              </span>
                            </div>
                          )}

                          {/* Stepper trực quan cho luồng Hợp đồng (Nhân sự & TP -> Giám đốc -> Nhân sự nhận HĐ) */}
                          {(a.request_type === "contract_new" || a.request_type === "contract_renew") && a.workflow_stage && a.workflow_stage !== "standard" && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className={`px-2 py-0.5 rounded-full font-semibold ${
                                a.employee_confirmed_at ? "bg-emerald-100 text-emerald-800" : "bg-blue-50 text-blue-800 border border-blue-200"
                              }`}>
                                {a.employee_confirmed_at ? "✓ Nhân sự đã xác nhận lương" : "⏳ Chờ Nhân sự xác nhận lương"}
                              </span>
                              <span className={`px-2 py-0.5 rounded-full font-semibold ${
                                a.manager_confirmed_at ? "bg-emerald-100 text-emerald-800" : "bg-blue-50 text-blue-800 border border-blue-200"
                              }`}>
                                {a.manager_confirmed_at
                                  ? `✓ Trưởng phòng đã xác nhận (${a.manager_confirmed_by_name || "TP"})`
                                  : "⏳ Chờ Trưởng phòng xác nhận"}
                              </span>
                              <span className="text-slate-400">→</span>
                              <span className={`px-2 py-0.5 rounded-full font-semibold ${
                                a.director_approved_at || a.status === "approved"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : a.workflow_stage === "director_approval"
                                  ? "bg-amber-100 text-amber-900"
                                  : "bg-slate-100 text-slate-500"
                              }`}>
                                {a.director_approved_at || a.status === "approved" ? "✓ Giám đốc duyệt → Nhân sự nhận HĐ" : "Giám đốc duyệt cuối"}
                              </span>
                            </div>
                          )}

                          <div className="text-xs text-slate-500">
                            Người lập đề xuất: <b>{a.created_by_name}</b> • Thời gian gửi: {new Date(a.created_at).toLocaleString("vi-VN")}
                            {a.approved_by_name && <> • Người xử lý cuối: <b>{a.approved_by_name}</b></>}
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

                          {a.feedback_note && (
                            <div className="text-xs text-orange-900 bg-orange-50 border border-orange-200 px-3 py-2 rounded-lg space-y-1">
                              <div>
                                <b>Phản hồi ngược báo sai thông tin ({a.feedback_by_name || "Nhân sự / Trưởng phòng"}):</b> {a.feedback_note}
                              </div>
                              {user.role === "hr_admin" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTab("employees");
                                    selectEmployee(a.target_employee_id);
                                  }}
                                  className="text-xs font-bold text-orange-700 underline cursor-pointer"
                                >
                                  Mở Hồ sơ 360° để chỉnh sửa &amp; gửi lại →
                                </button>
                              )}
                            </div>
                          )}

                          {/* Hành động xác nhận thông tin & mức lương / Feedback ngược ngay trên Tab Phê duyệt */}
                          {(canConfirmAsEmp || canConfirmAsMgr) && a.target_entity_id && (
                            <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200 text-xs space-y-2">
                              <label className="flex items-start gap-2 cursor-pointer font-semibold text-blue-950">
                                <input
                                  type="checkbox"
                                  checked={Boolean(approvalSalaryConfirm[a.id])}
                                  onChange={(e) =>
                                    setApprovalSalaryConfirm({ ...approvalSalaryConfirm, [a.id]: e.target.checked })
                                  }
                                  className="mt-0.5"
                                />
                                <span>
                                  Tôi xác nhận thông tin hợp đồng và mức lương đề xuất là chính xác.
                                </span>
                              </label>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!approvalSalaryConfirm[a.id]) {
                                      showToast("Vui lòng tích chọn xác nhận mức lương trước khi đồng ý.");
                                      return;
                                    }
                                    try {
                                      const res = await apiFetch<any>(`/api/contracts/${a.target_entity_id}/confirm-review`, {
                                        method: "POST",
                                        body: JSON.stringify({ action: "confirm", confirm_salary: true }),
                                      });
                                      showToast(res.message || "Đã xác nhận thông tin & mức lương!");
                                      await loadAll(user);
                                    } catch (e: unknown) {
                                      showToast(e instanceof Error ? e.message : "Không thể xác nhận");
                                    }
                                  }}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                                >
                                  Xác nhận thông tin &amp; mức lương
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setApprovalFeedbackTarget(a);
                                    setApprovalFeedbackNote("");
                                  }}
                                  className="bg-orange-100 hover:bg-orange-200 text-orange-900 border border-orange-300 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                                >
                                  Báo sai thông tin (Feedback ngược HR)
                                </button>
                              </div>
                            </div>
                          )}

                          {a.reject_reason && (
                            <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                              <b>Lý do từ chối:</b> {a.reject_reason}
                            </div>
                          )}
                        </div>

                        {a.status === "pending" && !isEmpMgrStage && (user.role === "dept_manager" || user.role === "director" || user.role === "hr_admin") && (
                          <div className="flex flex-col items-end gap-2">
                            <div className="flex gap-2">
                              <button
                                disabled={!canApprove}
                                onClick={async () => {
                                  try {
                                    const res = await apiFetch<any>(`/api/approvals/${a.id}/decide`, { method: "POST", body: JSON.stringify({ decision: "approved" }) });
                                    showToast(res?.message || "Đã phê duyệt thành công!");
                                    await loadAll(user);
                                  } catch (e: unknown) {
                                    showToast(e instanceof Error ? e.message : "Không thể duyệt");
                                  }
                                }}
                                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {a.required_approver_role === "hr_admin" ? "HR Đồng ý & Ban hành" : "Phê duyệt"}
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
                                {roleMismatch
                                  ? `Yêu cầu thẩm quyền: ${ROLE_LABELS[a.required_approver_role] || a.required_approver_role}`
                                  : "Bị khóa theo quy tắc tách nhiệm vụ"}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                {approvals.filter((a) => approvalFilter === "all" || a.status === "pending" || a.status === "feedback_requested").length === 0 && (
                  <div className="p-10 text-center text-slate-400 text-sm">Không có yêu cầu nào trong hàng chờ.</div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: THƯ VIỆN PHÁP LÝ & SỔ QUẢN LÝ LAO ĐỘNG (NGHỊ ĐỊNH 145/2020) */}
          {tab === "legal_book" && (
            <div className="space-y-6">
              {/* PHẦN 0: AUTONOMOUS LEGAL WATCHDOG & AI DIFF ENGINE (CRAWLER TỰ HÀNH) */}
              <LegalWatchdogPanel onShowToast={showToast} userRole={user.role} />

              {/* Phần 1: Sổ quản lý lao động & Báo cáo biến động Mẫu 01/PLI (Điều 3 & Điều 4 NĐ 145/2020/NĐ-CP) */}
              {laborBook && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-sm text-slate-900">
                        Sổ Quản lý Lao động & Mẫu 01/PLI (NĐ 145/2020)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Báo cáo định kỳ 6 tháng (trước 05/6) & hằng năm (trước 05/12).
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
                      <FileDown className="w-4 h-4" /> Xuất Excel (.CSV)
                    </button>
                  </div>

                  {/* Thẻ thống kê Mẫu 01/PLI */}
                  <div className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white border-b border-slate-100 text-xs">
                    <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 card-interactive">
                      <div className="text-slate-500 font-medium">Tổng số lao động</div>
                      <div className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">
                        {laborBook.summary_01_pli.total_employees} <span className="text-xs font-normal text-slate-500">(Nữ: {laborBook.summary_01_pli.female_count})</span>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200/80 card-interactive">
                      <div className="text-blue-700 font-medium">HĐ Không xác định thời hạn</div>
                      <div className="text-xl font-semibold text-blue-900 mt-1 tabular-nums">{laborBook.summary_01_pli.indefinite_contracts}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-teal-50/60 border border-teal-200/80 card-interactive">
                      <div className="text-teal-700 font-medium">HĐ Xác định thời hạn (≤36 tháng)</div>
                      <div className="text-xl font-semibold text-teal-900 mt-1 tabular-nums">{laborBook.summary_01_pli.fixed_term_contracts}</div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 card-interactive">
                      <div className="text-amber-800 font-medium">Thử việc / Đã nghỉ việc</div>
                      <div className="text-xl font-semibold text-amber-900 mt-1 tabular-nums">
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
                          <th className="p-3 text-left">Thời điểm chấm dứt HĐLĐ</th>
                          <th className="p-3 text-left">Lý do thôi việc</th>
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
                            <td className="p-3 text-slate-600">{r.termination_date || (r.current_status === "resigned" ? "Đã chấm dứt" : "—")}</td>
                            <td className="p-3 text-slate-600">{r.termination_reason || (r.current_status === "resigned" ? "Nghỉ việc theo nguyện vọng" : "—")}</td>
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
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-slate-900">Căn cứ pháp lý (v{rulebook.version})</h2>
                      <p className="text-xs text-slate-500">
                        Quy tắc đối chiếu trực tiếp từ văn bản pháp luật chính thống.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                        <input
                          value={ruleSearch}
                          onChange={(e) => setRuleSearch(e.target.value)}
                          placeholder="Tìm Điều luật (VD: Điều 25)..."
                          className="bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 text-xs w-52 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <span className="text-xs px-3 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold">
                        {rulebook.review_note}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {(rulebook.citations || [])
                      .filter((c: any) => {
                        const q = ruleSearch.trim().toLowerCase();
                        return (
                          !q ||
                          (c.article || "").toLowerCase().includes(q) ||
                          (c.document_number || "").toLowerCase().includes(q) ||
                          (c.summary_quote || "").toLowerCase().includes(q)
                        );
                      })
                      .map((c: any) => (
                      <div key={c.rule_id} className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-2 flex flex-col justify-between card-interactive">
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
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden">
              <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <h2 className="font-semibold text-sm text-slate-900">
                    Nhật ký kiểm toán (Bất biến)
                  </h2>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    <input
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Tìm hành động, vai trò..."
                      className="bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 text-xs w-48 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    onClick={() => {
                      const headers = ["Mã số", "Thời gian", "Vai trò", "Nghiệp vụ", "Phân loại", "Chi tiết"];
                      const rows = [
                        headers.join(","),
                        ...auditLogs.map((l) =>
                          [
                            l.id,
                            `"${new Date(l.created_at).toLocaleString("vi-VN")}"`,
                            `"${ROLE_LABELS[l.actor_role] || l.actor_role}"`,
                            `"${AUDIT_ACTION_LABELS[l.action] || l.action}"`,
                            `"${ENTITY_TYPE_LABELS[l.entity_type] || l.entity_type}"`,
                            `"${String(formatAuditDetails(l.details_json)).replace(/"/g, '""')}"`,
                          ].join(",")
                        ),
                      ];
                      const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8;" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `Nhat_Ky_Kiem_Toan_${new Date().toISOString().slice(0, 10)}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                      showToast("Đã xuất Nhật ký kiểm toán (.CSV)!");
                    }}
                    className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-3 py-1.5 rounded-lg cursor-pointer transition active:scale-95"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Xuất CSV
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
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
                    {auditLogs
                      .filter((l) => {
                        const q = auditSearch.trim().toLowerCase();
                        if (!q) return true;
                        const actionLabel = (AUDIT_ACTION_LABELS[l.action] || l.action || "").toLowerCase();
                        const roleLabel = (ROLE_LABELS[l.actor_role] || l.actor_role || "").toLowerCase();
                        const detail = String(formatAuditDetails(l.details_json) || "").toLowerCase();
                        return actionLabel.includes(q) || roleLabel.includes(q) || detail.includes(q);
                      })
                      .map((l) => (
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
