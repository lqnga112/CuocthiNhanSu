"use client";

import { useEffect, useState } from "react";
import { apiFetch, AuthUser } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/labels";
import { CheckCircle2, KeyRound, Lock, Mail, Plus, Server, Settings, ShieldCheck, Sparkles, Unlock, Users } from "lucide-react";

interface SystemAdminPanelProps {
  user: AuthUser;
  meta: {
    departments: { id: string; code: string; name: string }[];
    positions: { id: string; code: string; title: string }[];
    configs?: { key: string; value: string; description: string }[];
  };
  employees: any[];
  onRefreshAll: () => Promise<void>;
  showToast: (msg: string) => void;
}

export default function SystemAdminPanel({
  user,
  meta,
  employees,
  onRefreshAll,
  showToast,
}: SystemAdminPanelProps) {
  const [usersList, setUsersList] = useState<any[]>([]);
  const [statusInfo, setStatusInfo] = useState<any | null>(null);
  const [thresholdPct, setThresholdPct] = useState<number>(15);
  const [defaultHorizon, setDefaultHorizon] = useState<number>(30);
  const [issuedCreds, setIssuedCreds] = useState<{ email: string; tempPassword: string } | null>(null);

  const [newUserForm, setNewUserForm] = useState({
    email: "",
    full_name: "",
    role: "employee",
    department_id: meta.departments[0]?.id || "",
    employee_id: "",
    password: "",
  });

  async function loadAdminData() {
    try {
      const [uRows, st] = await Promise.all([
        apiFetch<any[]>("/api/users"),
        apiFetch<any>("/api/system/integrations-status"),
      ]);
      setUsersList(uRows);
      setStatusInfo(st);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Không tải được dữ liệu quản trị");
    }
  }

  useEffect(() => {
    loadAdminData();
    const th = meta.configs?.find((c) => c.key === "salary_increase_threshold_pct");
    if (th) setThresholdPct(Number(th.value));
    const hz = meta.configs?.find((c) => c.key === "default_alert_horizon_days");
    if (hz) setDefaultHorizon(Number(hz.value));
  }, [meta.configs]);

  return (
    <div className="space-y-6">
      {/* 1. Trạng thái Kết nối Hạ tầng Production */}
      {statusInfo && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200">
              <Server className="w-5 h-5" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">Môi trường vận hành</div>
              <div className="text-emerald-700 font-semibold">
                {statusInfo.production_mode ? "Production" : "Thử nghiệm"}
              </div>
              <div className="text-slate-500">PostgreSQL Bitemporal • RBAC</div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-200">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">AI: {statusInfo.gemini_model}</div>
              <div className={statusInfo.gemini_configured ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
                {statusInfo.gemini_configured ? "Đã kết nối API Key" : "Chưa có API Key (Dùng fallback)"}
              </div>
              <div className="text-slate-500">Dự phòng: {statusInfo.gemini_fallback_model}</div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600 border border-purple-200">
              <Mail className="w-5 h-5" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">Dịch vụ Email</div>
              <div className={statusInfo.smtp_configured || statusInfo.resend_configured ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
                {statusInfo.smtp_configured
                  ? `Gmail SMTP (${statusInfo.smtp_user})`
                  : statusInfo.resend_configured
                  ? "Resend API đã kết nối"
                  : "Chưa cấu hình SMTP (Dùng Copy Link)"}
              </div>
              <div className="text-slate-500">Gửi Magic Link & Tài khoản mới</div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Cấu hình Tham số Phê duyệt Hệ thống (Chỉ Ban Giám đốc chỉnh sửa) */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-600" /> Quy tắc phê duyệt & cảnh báo
            </h2>
            <p className="text-xs text-slate-500">
              Áp dụng tức thời cho mọi đề xuất hợp đồng & điều chuyển.
            </p>
          </div>
          {user.role !== "director" && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold">
              Chỉ Ban Giám đốc được sửa
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs items-end">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Ngưỡng % tăng lương Giám đốc duyệt
            </label>
            <input
              type="number"
              disabled={user.role !== "director"}
              value={thresholdPct}
              onChange={(e) => setThresholdPct(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Cảnh báo hết hạn HĐ mặc định (ngày)
            </label>
            <input
              type="number"
              disabled={user.role !== "director"}
              value={defaultHorizon}
              onChange={(e) => setDefaultHorizon(Number(e.target.value))}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 disabled:bg-slate-100"
            />
          </div>
          {user.role === "director" && (
            <button
              onClick={async () => {
                try {
                  await apiFetch("/api/system/configs", {
                    method: "PATCH",
                    body: JSON.stringify({
                      salary_increase_threshold_pct: thresholdPct,
                      default_alert_horizon_days: defaultHorizon,
                    }),
                  });
                  showToast("Đã lưu cấu hình tham số phê duyệt hệ thống!");
                  await onRefreshAll();
                } catch (e: unknown) {
                  showToast(e instanceof Error ? e.message : "Lỗi cập nhật cấu hình");
                }
              }}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 rounded-xl cursor-pointer transition"
            >
              Lưu cấu hình
            </button>
          )}
        </div>
      </div>

      {/* 3. Cấp mới & Quản lý Tài khoản Người dùng (RBAC 4 vai trò) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3.5 h-fit">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-600" /> Cấp tài khoản mới
          </h3>
          <div className="space-y-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Liên kết nhân sự (tùy chọn)</label>
              <select
                value={newUserForm.employee_id}
                onChange={(e) => {
                  const eid = e.target.value;
                  const found = employees.find((x) => x.id === eid);
                  setNewUserForm({
                    ...newUserForm,
                    employee_id: eid,
                    full_name: found ? found.full_name : newUserForm.full_name,
                    email: found?.email || newUserForm.email,
                    department_id: found?.department_id || newUserForm.department_id,
                  });
                }}
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              >
                <option value="">-- Không liên kết / Chọn nhân sự --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.employee_code} — {emp.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Họ và tên người dùng *</label>
              <input
                value={newUserForm.full_name}
                onChange={(e) => setNewUserForm({ ...newUserForm, full_name: e.target.value })}
                placeholder="Nguyễn Văn A"
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Email đăng nhập *</label>
              <input
                type="email"
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                placeholder="nhanvien@gts.vn"
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Vai trò phân quyền</label>
                <select
                  value={newUserForm.role}
                  onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                >
                  <option value="employee">Nhân viên</option>
                  <option value="dept_manager">Trưởng phòng</option>
                  <option value="hr_admin">Chuyên viên HR</option>
                  {user.role === "director" && <option value="director">Ban Giám đốc</option>}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Phòng ban</label>
                <select
                  value={newUserForm.department_id}
                  onChange={(e) => setNewUserForm({ ...newUserForm, department_id: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                >
                  {meta.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.code}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Mật khẩu tạm (trống = tự sinh ngẫu nhiên)</label>
              <input
                type="text"
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                placeholder="Để trống để hệ thống tự sinh ngẫu nhiên"
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
          </div>

          <button
            onClick={async () => {
              try {
                const res = await apiFetch<any>("/api/users", {
                  method: "POST",
                  body: JSON.stringify(newUserForm),
                });
                setIssuedCreds({ email: res.email, tempPassword: res.temporary_password });
                setNewUserForm({ ...newUserForm, email: "", full_name: "", employee_id: "", password: "" });
                showToast(res.message);
                await loadAdminData();
              } catch (e: unknown) {
                showToast(e instanceof Error ? e.message : "Lỗi cấp tài khoản");
              }
            }}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-xl text-xs cursor-pointer transition"
          >
            Tạo tài khoản
          </button>

          {issuedCreds && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1.5">
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Thông tin cấp tài khoản:
              </div>
              <div>Email: <b>{issuedCreds.email}</b></div>
              {issuedCreds.tempPassword ? (
                <div>Mật khẩu tạm: <code className="bg-white px-2 py-0.5 rounded border font-bold text-slate-900">{issuedCreds.tempPassword}</code></div>
              ) : (
                <div className="text-emerald-800">Mật khẩu tạm thời đã được gửi qua email bảo mật cho người dùng (không hiển thị công khai).</div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between">
            <h3 className="font-semibold text-sm text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" /> Tài khoản Hệ thống ({usersList.length})
            </h3>
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Chuẩn bcrypt
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4 text-left">Người dùng</th>
                  <th className="py-3 px-3 text-left">Vai trò</th>
                  <th className="py-3 px-3 text-left">Đơn vị</th>
                  <th className="py-3 px-3 text-left">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((u) => {
                  const shortRole =
                    u.role === "hr_admin"
                      ? "Chuyên viên HR"
                      : ROLE_LABELS[u.role] || u.role;
                  const cleanName = (u.full_name || "").replace(/\s*\([^)]*\)$/, "");
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 whitespace-nowrap">{cleanName}</div>
                        <div className="text-slate-500 text-[11px]">{u.email}</div>
                      </td>
                      <td className="py-3 px-3 font-medium text-blue-700 whitespace-nowrap">
                        {u.id !== user.id && (user.role === "director" || u.role !== "director") ? (
                          <select
                            value={u.role}
                            onChange={async (e) => {
                              const nextRole = e.target.value;
                              try {
                                const r = await apiFetch<any>(`/api/users/${u.id}/role`, {
                                  method: "PATCH",
                                  body: JSON.stringify({ role: nextRole }),
                                });
                                await loadAdminData();
                                showToast(r.message || "Đã cập nhật vai trò.");
                              } catch (err: unknown) {
                                showToast(err instanceof Error ? err.message : "Không thể đổi vai trò");
                              }
                            }}
                            className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium text-blue-700 cursor-pointer focus:outline-none focus:border-blue-500"
                          >
                            <option value="employee">Nhân viên</option>
                            <option value="dept_manager">Trưởng phòng</option>
                            <option value="hr_admin">Chuyên viên HR</option>
                            {user.role === "director" && <option value="director">Ban Giám đốc</option>}
                          </select>
                        ) : (
                          shortRole
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-[170px]">
                        {u.employee_code || u.department_name ? (
                          <div className="truncate" title={`${u.employee_code || ""} ${u.department_name || ""}`}>
                            {u.employee_code && <span className="font-semibold text-slate-800">{u.employee_code}</span>}
                            {u.employee_code && u.department_name ? " • " : ""}
                            {u.department_name || ""}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            u.is_active ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80" : "bg-rose-50 text-rose-700 border border-rose-200/80"
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${u.is_active ? "bg-emerald-500" : "bg-rose-500"}`} />
                          {u.is_active ? "Đang hoạt động" : "Đã khóa"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={async () => {
                            try {
                              const r = await apiFetch<any>(`/api/users/${u.id}/reset-password`, {
                                method: "POST",
                                body: JSON.stringify({}),
                              });
                              setIssuedCreds({ email: r.email, tempPassword: r.temporary_password });
                              showToast(`Đã cấp lại mật khẩu tạm cho ${r.email}`);
                            } catch (e: unknown) {
                              showToast(e instanceof Error ? e.message : "Không thể đặt lại mật khẩu");
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer transition"
                        >
                          <KeyRound className="w-3 h-3" /> Cấp MK
                        </button>
                        {u.id !== user.id && (
                          <button
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/users/${u.id}/toggle-active`, { method: "PATCH" });
                                await loadAdminData();
                                showToast("Đã cập nhật trạng thái tài khoản.");
                              } catch (e: unknown) {
                                showToast(e instanceof Error ? e.message : "Không thể khóa/mở khóa");
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition ${
                              u.is_active ? "bg-rose-50 hover:bg-rose-100 text-rose-700" : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {u.is_active ? <><Lock className="w-3 h-3" /> Khóa</> : <><Unlock className="w-3 h-3" /> Mở</>}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
