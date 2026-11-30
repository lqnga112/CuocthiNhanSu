"use client";

import { useMemo, useState } from "react";
import { BarChart3, PieChart, Users } from "lucide-react";

interface AnalyticsChartsProps {
  employees: {
    id: string;
    department_name?: string;
    current_status: string;
  }[];
  laborSummary?: {
    total_employees: number;
    female_count: number;
    indefinite_contracts: number;
    fixed_term_contracts: number;
    probation: number;
    resigned: number;
  } | null;
}

export default function AnalyticsCharts({ employees, laborSummary }: AnalyticsChartsProps) {
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);

  const deptStats = useMemo(() => {
    const map = new Map<string, { name: string; total: number; active: number; probation: number }>();
    for (const e of employees) {
      if (e.current_status === "resigned") continue;
      const name = e.department_name || "Chưa phân bổ";
      const cur = map.get(name) || { name, total: 0, active: 0, probation: 0 };
      cur.total += 1;
      if (e.current_status === "active") cur.active += 1;
      else if (e.current_status === "probation") cur.probation += 1;
      map.set(name, cur);
    }
    const list = Array.from(map.values()).sort((a, b) => b.total - a.total);
    const maxVal = Math.max(1, ...list.map((d) => d.total));
    return { list, maxVal, totalActiveHeadcount: list.reduce((s, d) => s + d.total, 0) };
  }, [employees]);

  const contractSlices = useMemo(() => {
    const indef = laborSummary?.indefinite_contracts ?? 0;
    const fixed = laborSummary?.fixed_term_contracts ?? 0;
    const prob = laborSummary?.probation ?? employees.filter((e) => e.current_status === "probation").length;
    const items = [
      { key: "indefinite", label: "Không xác định TH", value: indef, color: "#2563eb", dot: "bg-blue-600" },
      { key: "fixed", label: "Xác định TH (≤36t)", value: fixed, color: "#0d9488", dot: "bg-teal-600" },
      { key: "probation", label: "Thử việc", value: prob, color: "#f59e0b", dot: "bg-amber-500" },
    ];
    const total = items.reduce((s, x) => s + x.value, 0);
    return { items, total };
  }, [laborSummary, employees]);

  const statusBreakdown = useMemo(() => {
    const active = employees.filter((e) => e.current_status === "active").length;
    const probation = employees.filter((e) => e.current_status === "probation").length;
    const resigned = employees.filter((e) => e.current_status === "resigned").length;
    const total = Math.max(1, active + probation + resigned);
    const female = laborSummary?.female_count ?? 0;
    const totalEmp = laborSummary?.total_employees ?? active + probation;
    const male = Math.max(0, totalEmp - female);
    return { active, probation, resigned, total, female, male, totalEmp };
  }, [employees, laborSummary]);

  // SVG Donut geometry
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let cumulativeOffset = 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Chart 1: Nhân sự theo Phòng ban */}
      <div className="lg:col-span-5 bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs card-interactive">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 border border-blue-200/70 flex items-center justify-center">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Nhân sự theo Phòng ban</h3>
              <p className="text-[11px] text-slate-400">Đang làm việc: {deptStats.totalActiveHeadcount} người</p>
            </div>
          </div>
        </div>

        {deptStats.list.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">Chưa có dữ liệu phòng ban.</div>
        ) : (
          <div className="space-y-3">
            {deptStats.list.map((d) => {
              const pct = Math.round((d.total / deptStats.maxVal) * 100);
              const share = deptStats.totalActiveHeadcount > 0 ? Math.round((d.total / deptStats.totalActiveHeadcount) * 100) : 0;
              return (
                <div key={d.name} className="group space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 truncate max-w-[68%]" title={d.name}>
                      {d.name}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      <b className="text-slate-900">{d.total}</b> ({share}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-cyan-500 rounded-full transition-all duration-500 group-hover:brightness-110"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Chart 2: Tỷ lệ loại Hợp đồng (Donut) */}
      <div className="lg:col-span-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs card-interactive flex flex-col">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 border border-teal-200/70 flex items-center justify-center">
            <PieChart className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Tỷ lệ loại Hợp đồng</h3>
            <p className="text-[11px] text-slate-400">Phân bổ hợp đồng hiện hiệu lực</p>
          </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-5 py-2">
          <div className="relative w-40 h-40 shrink-0">
            <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
              <circle
                cx="66"
                cy="66"
                r={radius}
                fill="transparent"
                stroke="currentColor"
                strokeWidth="16"
                className="text-slate-100"
              />
              {contractSlices.total > 0 &&
                contractSlices.items.map((slice) => {
                  const len = (slice.value / contractSlices.total) * circumference;
                  const dashOffset = -cumulativeOffset;
                  cumulativeOffset += len;
                  const isHovered = hoveredSlice === slice.key;
                  return (
                    <circle
                      key={slice.key}
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="transparent"
                      stroke={slice.color}
                      strokeWidth={isHovered ? 19 : 16}
                      strokeDasharray={`${len} ${circumference - len}`}
                      strokeDashoffset={dashOffset}
                      className="transition-all duration-300 cursor-pointer"
                      onMouseEnter={() => setHoveredSlice(slice.key)}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                  );
                })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold text-slate-900 tabular-nums">
                {hoveredSlice
                  ? contractSlices.items.find((x) => x.key === hoveredSlice)?.value ?? 0
                  : contractSlices.total}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">
                {hoveredSlice ? "Hợp đồng" : "Tổng HĐ"}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 w-full text-xs">
            {(() => {
              const total = contractSlices.total;
              const raw = contractSlices.items.map((it) => (total > 0 ? (it.value / total) * 100 : 0));
              const floored = raw.map((v) => Math.floor(v));
              let rem = total > 0 ? 100 - floored.reduce((a, b) => a + b, 0) : 0;
              const order = raw
                .map((v, idx) => ({ idx, frac: v - floored[idx] }))
                .sort((a, b) => b.frac - a.frac);
              for (let i = 0; i < rem && i < order.length; i++) floored[order[i].idx] += 1;

              return contractSlices.items.map((item, idx) => {
                const pct = floored[idx] ?? 0;
                return (
                  <div
                    key={item.key}
                    onMouseEnter={() => setHoveredSlice(item.key)}
                    onMouseLeave={() => setHoveredSlice(null)}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg transition cursor-pointer ${
                      hoveredSlice === item.key ? "bg-slate-100" : ""
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${item.dot}`} />
                      <span className="text-slate-700">{item.label}</span>
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                      {item.value} <span className="text-slate-400 font-normal">({pct}%)</span>
                    </span>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* Chart 3: Trạng thái & Cơ cấu Giới tính */}
      <div className="lg:col-span-3 bg-white p-5 rounded-xl border border-slate-200/90 shadow-xs card-interactive flex flex-col">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200/70 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Trạng thái & Giới tính</h3>
            <p className="text-[11px] text-slate-400">Tổng hồ sơ: {employees.length}</p>
          </div>
        </div>

        {/* Stacked status bar */}
        <div className="flex-1 flex flex-col justify-center space-y-4 py-2">
          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${(statusBreakdown.active / statusBreakdown.total) * 100}%` }}
              title={`Chính thức: ${statusBreakdown.active}`}
            />
            <div
              className="h-full bg-amber-400 transition-all duration-500"
              style={{ width: `${(statusBreakdown.probation / statusBreakdown.total) * 100}%` }}
              title={`Thử việc: ${statusBreakdown.probation}`}
            />
            <div
              className="h-full bg-slate-400 transition-all duration-500"
              style={{ width: `${(statusBreakdown.resigned / statusBreakdown.total) * 100}%` }}
              title={`Đã nghỉ: ${statusBreakdown.resigned}`}
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[11px] pt-1">
            <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-center">
              <div className="font-bold text-emerald-600 text-sm tabular-nums">{statusBreakdown.active}</div>
              <div className="text-slate-500">Chính thức</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-center">
              <div className="font-bold text-amber-600 text-sm tabular-nums">{statusBreakdown.probation}</div>
              <div className="text-slate-500">Thử việc</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 text-center">
              <div className="font-bold text-slate-600 text-sm tabular-nums">{statusBreakdown.resigned}</div>
              <div className="text-slate-500">Đã nghỉ</div>
            </div>
          </div>
        </div>

        {/* Gender split */}
        <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-500">
            <span>Tỷ lệ Nam / Nữ</span>
            <span className="font-semibold text-slate-800 tabular-nums">
              {statusBreakdown.male} / {statusBreakdown.female}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
            <div
              className="h-full bg-blue-500 transition-all duration-500"
              style={{
                width: `${
                  statusBreakdown.totalEmp > 0 ? (statusBreakdown.male / statusBreakdown.totalEmp) * 100 : 50
                }%`,
              }}
            />
            <div
              className="h-full bg-pink-400 transition-all duration-500"
              style={{
                width: `${
                  statusBreakdown.totalEmp > 0 ? (statusBreakdown.female / statusBreakdown.totalEmp) * 100 : 50
                }%`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
