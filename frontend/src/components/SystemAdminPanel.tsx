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
              <div className="font-bold text-slate-900">Chế độ Vận hành Thực tế</div>
              <div className="text-emerald-700 font-semibold">
                {statusInfo.production_mode ? "Production (Đã tắt Demo Mode)" : "Chế độ Thử nghiệm"}
              </div>
              <div className="text-slate-500">PostgreSQL Bitemporal • RBAC 4 vai trò</div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 border border-blue-200">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">Mô hình AI: {statusInfo.gemini_model}</div>
              <div className={statusInfo.gemini_configured ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
                {statusInfo.gemini_configured ? "Đã kết nối GEMINI_API_KEY thật" : "Chưa điền GEMINI_API_KEY trong .env (Chạy dự phòng)"}
              </div>
              <div className="text-slate-500">Dự phòng: {statusInfo.gemini_fallback_model}</div>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600 border border-purple-200">
              <Mail className="w-5 h-5" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-slate-900">Dịch vụ Gửi Email Nghiệp vụ</div>
              <div className={statusInfo.smtp_configured || statusInfo.resend_configured ? "text-emerald-700 font-semibold" : "text-amber-700 font-semibold"}>
                {statusInfo.smtp_configured
                  ? `Gmail SMTP (${statusInfo.smtp_user})`
                  : statusInfo.resend_configured
                  ? "Resend API đã kết nối"
                  : "Chưa điền SMTP_USER/SMTP_PASSWORD (Hỗ trợ Copy Link)"}
              </div>
              <div className="text-slate-500">Gửi Magic Link & Tài khoản nhân viên mới</div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Cấu hình Tham số Phê duyệt Hệ thống (Chỉ Ban Giám đốc chỉnh sửa) */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-600" /> Cấu hình Quy tắc Phê duyệt & Cảnh báo Doanh nghiệp
            </h2>
            <p className="text-xs text-slate-500">
              Tham số được lưu trực tiếp trong Cơ sở dữ liệu và áp dụng tức thời cho mọi đề xuất hợp đồng / điều chuyển
            </p>
          </div>
          {user.role !== "director" && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold">
              Chỉ Ban Giám đốc có quyền thay đổi
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs items-end">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Ngưỡng % tăng lương bắt buộc Ban Giám đốc duyệt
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
              Tầm nhìn cảnh báo hết hạn HĐ mặc định (ngày)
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
              Lưu Tham số Hệ thống
            </button>
          )}
        </div>
      </div>

      {/* 3. Cấp mới & Quản lý Tài khoản Người dùng (RBAC 4 vai trò) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3.5 h-fit">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-600" /> Cấp Tài khoản Đăng nhập Mới
          </h3>
          <div className="space-y-2.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Liên kết Hồ sơ Nhân sự (tùy chọn)</label>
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
              <label className="block font-semibold text-slate-600 mb-1">Mật khẩu khởi tạo (để trống = mặc định là 1)</label>
              <input
                type="text"
                value={newUserForm.password}
                onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                placeholder="Mặc định: 1"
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
            Tạo Tài khoản Hệ thống
          </button>

          {issuedCreds && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1.5">
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Thông tin đăng nhập vừa cấp:
              </div>
              <div>Email: <b>{issuedCreds.email}</b></div>
              <div>Mật khẩu tạm: <code className="bg-white px-2 py-0.5 rounded border font-bold text-slate-900">{issuedCreds.tempPassword}</code></div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" /> Danh sách Tài khoản Hệ thống ({usersList.length})
            </h3>
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Mã hóa mật khẩu chuẩn bcrypt
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="p-3 text-left">Người dùng</th>
                  <th className="p-3 text-left">Vai trò</th>
                  <th className="p-3 text-left">Nhân sự / Phòng ban</th>
                  <th className="p-3 text-left">Trạng thái</th>
                  <th className="p-3 text-right">Thao tác quản trị</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{u.full_name}</div>
                      <div className="text-slate-500">{u.email}</div>
                    </td>
                    <td className="p-3 font-semibold text-blue-700">{ROLE_LABELS[u.role] || u.role}</td>
                    <td className="p-3 text-slate-600">
                      {u.employee_code ? <b>{u.employee_code}</b> : "—"} {u.department_name ? `• ${u.department_name}` : ""}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full font-bold ${u.is_active ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                        {u.is_active ? "Đang hoạt động" : "Đã khóa"}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" /> Cấp lại MK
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
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                            u.is_active ? "bg-red-50 hover:bg-red-100 text-red-700" : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {u.is_active ? <><Lock className="w-3 h-3" /> Khóa</> : <><Unlock className="w-3 h-3" /> Mở</>}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
