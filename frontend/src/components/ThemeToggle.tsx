"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("tf_theme");
    const isDark =
      saved === "dark" ||
      (!saved && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("tf_theme", next ? "dark" : "light");
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={dark ? "Chuyển sang chế độ Sáng" : "Chuyển sang chế độ Tối"}
      aria-label={dark ? "Chuyển sang chế độ Sáng" : "Chuyển sang chế độ Tối"}
      className={`group nav-sweep inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 hover:border-blue-300 text-slate-700 text-xs font-medium transition-all duration-150 active:scale-95 cursor-pointer ${className}`}
    >
      {dark ? (
        <>
          <Sun className="w-4 h-4 text-amber-400 transition-transform duration-300 group-hover:rotate-45" />
          <span className="hidden sm:inline">Sáng</span>
        </>
      ) : (
        <>
          <Moon className="w-4 h-4 text-slate-600 transition-transform duration-300 group-hover:-rotate-12 group-hover:text-blue-600" />
          <span className="hidden sm:inline">Tối</span>
        </>
      )}
    </button>
  );
}
