export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
export const PUBLIC_REGISTRATION_ENABLED = process.env.NEXT_PUBLIC_PUBLIC_REGISTRATION_ENABLED === "true";

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: "employee" | "hr_admin" | "dept_manager" | "director";
  department_id: string | null;
  employee_id: string | null;
  must_change_password?: boolean;
}

export function setAuthSession(user: AuthUser) {
  localStorage.removeItem("tf_token");
  localStorage.setItem("tf_user", JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem("tf_token");
  localStorage.removeItem("tf_user");
}

export function getTimeWarpDays(): number {
  if (typeof document === "undefined") return 0;
  const match = document.cookie.match(/(?:^|;\s*)tf_time_warp_days=(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

export function setTimeWarpDays(days: number) {
  document.cookie = `tf_time_warp_days=${days}; path=/; max-age=86400`;
}

export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  const warp = getTimeWarpDays();
  if (warp > 0) headers.set("X-Time-Warp-Days", String(warp));
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const msg = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
    if (res.status === 401 && !path.startsWith("/api/auth/")) {
      clearAuthSession();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("tf-session-expired", { detail: msg }));
      }
    }
    throw new Error(msg || "Lỗi gọi API");
  }
  return res.json();
}
