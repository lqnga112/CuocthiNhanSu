"use client";

import { useState } from "react";
import { DEMO_MODE } from "@/lib/api";
import ThemeToggle from "@/components/ThemeToggle";
import { ShieldCheck, Sparkles, Clock, FileCheck2, Lock, ArrowRight, UserPlus, LogIn } from "lucide-react";

interface LoginScreenProps {
  demoAccounts: { email: string; full_name: string; role: string }[];
  publicRegistrationEnabled: boolean;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (fullName: string, email: string, password: string) => Promise<void>;
  authError: string | null;
}

const ROLE_BADGE: Record<string, { label: string; color: string }> = {
  director: { label: "Ban Giám đốc", color: "bg-purple-100 text-purple-700 border-purple-200" },
  dept_manager: { label: "Trưởng phòng", color: "bg-blue-100 text-blue-700 border-blue-200" },
  hr_admin: { label: "Chuyên viên HR", color: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  employee: { label: "Nhân viên", color: "bg-amber-100 text-amber-700 border-amber-200" },
};

export default function LoginScreen({ demoAccounts, publicRegistrationEnabled, onLogin, onRegister, authError }: LoginScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    if (mode === "register") {
      if (password.length < 6) {
        setLocalError("Mật khẩu phải có ít nhất 6 ký tự.");
        return;
      }
      if (password !== confirmPassword) {
        setLocalError("Mật khẩu xác nhận không khớp.");
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === "login") {
        await onLogin(email, password);
      } else {
        await onRegister(fullName, email, password);
      }
    } finally {
      setLoading(false);
    }
  }

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-950">
      {/* Left Brand Showcase */}
      <div className="lg:col-span-7 p-8 lg:p-16 flex flex-col justify-between bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl pointer-events-none animate-float-slow" />
        <div className="absolute -bottom-28 -left-24 w-80 h-80 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none animate-float-slow" style={{ animationDelay: "3s" }} />
        <div className="relative z-10 animate-fade-up">
          <div className="nav-sweep inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-300 text-xs font-semibold tracking-wide">
            <Sparkles className="w-3.5 h-3.5 animate-pulse" /> AI BUILDATHON 2026 • GTS VIỆT NAM
          </div>
          <h1 className="text-4xl lg:text-5xl font-extrabold tracking-tight mt-6 leading-tight">
            <span className="hero-sparkle">TalentFlow</span>{" "}
            <span className="hero-ai-sparkle">AI</span>
          </h1>
          <p className="text-slate-300 text-lg mt-3 max-w-xl">
            Nền tảng Quản trị Hồ sơ, Hợp đồng Lao động & Vòng đời Công tác thông minh — chuẩn hóa từ Onboarding đến Offboarding.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-10 relative z-10">
          {[
            { icon: FileCheck2, title: "Deterministic Legal Engine", desc: "Kiểm tra Điều 20, 25, 26 BLLĐ 2019 & tóm tắt Contract Diff." },
            { icon: Clock, title: "Bitemporal Time Travel", desc: "Tra cứu chính xác trạng thái nhân sự tại bất kỳ ngày quá khứ nào." },
            { icon: ShieldCheck, title: "Bảo mật Nghị định 13", desc: "PII Masking tầng DB, Storage private & Audit Log bất biến." },
            { icon: Sparkles, title: "Magic Link + QR / Gemini 3.8", desc: "Đọc QR trên ảnh gốc trước resize, AI fallback & form nhập tay." },
          ].map((item, i) => (
            <div
              key={i}
              className={`group nav-sweep p-4 rounded-xl bg-white/5 border border-white/10 backdrop-blur-sm hover:bg-white/[0.09] hover:border-blue-400/40 hover:-translate-y-1 hover:shadow-lg hover:shadow-blue-500/10 transition-all duration-200 animate-fade-up stagger-${i + 1}`}
            >
              <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-400/25 flex items-center justify-center mb-2.5 transition-transform duration-200 group-hover:scale-110 group-hover:bg-blue-500/25">
                <item.icon className="w-4 h-4 text-blue-300" />
              </div>
              <div className="font-semibold text-sm text-white group-hover:text-blue-200 transition-colors">{item.title}</div>
              <div className="text-xs text-slate-400 mt-1 leading-relaxed">{item.desc}</div>
            </div>
          ))}
        </div>

        <div className="text-xs text-slate-400 relative z-10">
          Hệ thống Quản trị Nhân sự Nội bộ • GTS Việt Nam • Tích hợp Google Gemini 3.8 Flash & PostgreSQL Bitemporal
        </div>
      </div>

      {/* Right Login / Register Card */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 lg:p-12 bg-slate-50 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-8 animate-fade-up">
          <div className="flex items-center gap-2 text-slate-900 mb-1">
            {mode === "login" ? <Lock className="w-5 h-5 text-blue-600" /> : <UserPlus className="w-5 h-5 text-blue-600" />}
            <h2 className="text-xl font-bold">{mode === "login" ? "Đăng nhập Hệ thống" : "Đăng ký Tài khoản"}</h2>
          </div>
          <p className="text-xs text-slate-500 mb-5">
            {mode === "login"
              ? "Xác thực JWT thật theo phân quyền RBAC 4 vai trò"
              : "Dành cho người chưa có tài khoản trên hệ thống — đăng ký để trải nghiệm các chức năng"}
          </p>

          {/* Mode Tabs with Smooth Sliding Pill */}
          {publicRegistrationEnabled ? <div className="relative grid grid-cols-2 p-1 bg-slate-100 rounded-xl mb-5 border border-slate-200/80">
            <div
              aria-hidden="true"
              className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white dark:bg-blue-600 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${mode === "register" ? "translate-x-full" : "translate-x-0"
                }`}
            />
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setLocalError(null);
              }}
              className={`group nav-sweep relative z-10 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors duration-200 active:scale-[0.98] focus:outline-none cursor-pointer ${mode === "login"
                ? "text-slate-900 dark:text-white"
                : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
            >
              <LogIn className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" /> Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setLocalError(null);
              }}
              className={`group nav-sweep relative z-10 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors duration-200 active:scale-[0.98] focus:outline-none cursor-pointer ${mode === "register"
                ? "text-slate-900 dark:text-white"
                : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
            >
              <UserPlus className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" /> Đăng ký
            </button>
          </div> : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Họ và tên</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  placeholder="Nguyễn Văn A"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                placeholder="ten@congty.vn"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Mật khẩu</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                placeholder={mode === "register" ? "Tối thiểu 6 ký tự" : ""}
              />
            </div>

            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Xác nhận mật khẩu</label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    placeholder="Nhập lại mật khẩu"
                  />
                </div>
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
                  Tài khoản tự đăng ký mặc định có vai trò <b>Nhân viên</b>. Quyền quản trị (HR Admin / Trưởng phòng / Ban Giám đốc) do Quản trị viên cấp.
                </div>
              </>
            )}

            {displayedError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {displayedError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 text-white font-semibold py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm transition-all duration-150 cursor-pointer"
            >
              {loading
                ? mode === "login"
                  ? "Đang xác thực..."
                  : "Đang tạo tài khoản..."
                : mode === "login"
                  ? "Đăng nhập"
                  : "Đăng ký tài khoản"}{" "}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {DEMO_MODE && demoAccounts.length > 0 && (
            <div className="mt-7 pt-6 border-t border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Tài khoản trải nghiệm nhanh</span>
                <span className="text-[11px] text-slate-400">Phân quyền 4 vai trò</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {demoAccounts.map((acc) => {
                  const badge = ROLE_BADGE[acc.role] || { label: acc.role, color: "bg-slate-100 text-slate-700" };
                  return (
                    <button
                      key={acc.email}
                      type="button"
                      onClick={() => onLogin(acc.email, "password123")}
                      className="text-left p-2.5 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 transition group cursor-pointer"
                    >
                      <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-md border ${badge.color}`}>
                        {badge.label}
                      </span>
                      <div className="text-xs font-semibold text-slate-800 mt-1.5 truncate group-hover:text-blue-700">
                        {acc.full_name.split(" (")[0]}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{acc.email}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
