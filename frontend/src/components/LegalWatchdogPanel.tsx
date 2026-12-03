"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "@/lib/api";
import {
  RefreshCw,
  FileText,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  Check,
  X,
  Bot,
  History,
  Lock
} from "lucide-react";

interface LegalSource {
  id: string;
  code: string;
  title: string;
  document_type: string;
  issued_by: string;
  issued_date: string;
  effective_date: string;
  source_url: string;
  current_status: string;
  last_scanned_at: string;
}

interface CrawlJob {
  id: string;
  triggered_by: string;
  status: string;
  sources_checked: number;
  changes_found: number;
  summary: string;
  started_at: string;
  completed_at: string;
}

interface Proposal {
  id: string;
  source_code: string;
  detected_title: string;
  detected_source_url: string;
  affected_article: string;
  current_rule_summary: string;
  proposed_new_rule: string;
  ai_analysis: string;
  severity: "high" | "medium" | "low";
  status: "pending" | "applied" | "dismissed";
  applied_at: string | null;
  created_at: string;
}

interface LegalRevision {
  id: string;
  version_number: number;
  version_label: string;
  proposal_id: string | null;
  source_code: string;
  detected_title: string | null;
  affected_article: string;
  previous_rule_text: string;
  new_rule_text: string;
  ai_analysis: string | null;
  action: "applied" | "dismissed";
  approved_by_name: string | null;
  approved_by_email: string | null;
  approved_at: string;
}

interface WatchdogData {
  is_active: boolean;
  cron_schedule: string;
  current_rulebook_version?: string;
  total_sources_monitored: number;
  pending_proposals_count: number;
  total_revisions_preserved?: number;
  last_scanned_at: string | null;
  last_job_status: string;
  sources: LegalSource[];
  recent_jobs: CrawlJob[];
  proposals: Proposal[];
  revisions?: LegalRevision[];
}

interface LegalWatchdogPanelProps {
  onShowToast: (msg: string) => void;
  userRole?: string;
}

export default function LegalWatchdogPanel({ onShowToast, userRole }: LegalWatchdogPanelProps) {
  const [data, setData] = useState<WatchdogData | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [activeModalProposal, setActiveModalProposal] = useState<Proposal | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const isDirector = userRole === "director";

  const loadStatus = async () => {
    try {
      setLoading(true);
      const res = await apiFetch<WatchdogData>("/api/legal/watchdog/status");
      setData(res);
    } catch (e: any) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleTriggerScan = async () => {
    try {
      setScanning(true);
      const res = await apiFetch<any>("/api/legal/watchdog/trigger-scan", { method: "POST" });
      onShowToast(res.data?.summary || res.message || "Đã hoàn thành rà soát Cổng VBPL Quốc gia!");
      await loadStatus();
      setHasScanned(true);
    } catch (e: any) {
      onShowToast(e.message || "Lỗi quét dữ liệu pháp luật");
    } finally {
      setScanning(false);
    }
  };

  const handleApplyProposal = async (proposalId: string, action: "apply" | "dismiss") => {
    try {
      setActionLoading(true);
      const res = await apiFetch<any>("/api/legal/watchdog/apply-proposal", {
        method: "POST",
        body: JSON.stringify({ proposal_id: proposalId, action }),
      });
      onShowToast(res.message);
      setActiveModalProposal(null);
      await loadStatus();
    } catch (e: any) {
      onShowToast(e.message || "Lỗi cập nhật quy tắc");
    } finally {
      setActionLoading(false);
    }
  };

  if (!data && loading) {
    return <div className="p-6 text-center text-slate-400">Đang tải trạng thái Legal Watchdog...</div>;
  }

  if (!data) return null;

  return (
    <div className="space-y-5">
      {/* BANNER TỔNG QUAN TỰ HÀNH & NÚT QUÉT */}
      <div className="bg-gradient-to-r from-indigo-900 via-blue-900 to-slate-900 text-white rounded-2xl p-6 shadow-md border border-indigo-700/50 relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Autonomous Legal Watchdog: Đang kích hoạt
            </div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Bot className="w-6 h-6 text-indigo-300" /> Giám sát Văn bản Pháp luật Tự động & AI Diff Engine
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              Hệ thống tự động lập lịch Cronjob quét Cổng thông tin điện tử Văn bản quy phạm pháp luật Quốc gia (vbpl.vn) hàng tháng. Khi phát hiện Luật/Nghị định mới hoặc sửa đổi, <b>AI Compliance Officer</b> tự động bóc tách điều khoản thay đổi, đánh giá rủi ro và đề xuất cập nhật Rulebook.
            </p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1">
              <span>⏱️ Lịch quét: <b>02:00 ngày 01 hàng tháng</b></span>
              <span>•</span>
              <span>📚 Theo dõi: <b>{data.total_sources_monitored} Văn bản Quốc gia</b></span>
              <span>•</span>
              <span>🛡️ Phiên bản Rulebook: <b>{data.current_rulebook_version || "v2.0"}</b> ({data.total_revisions_preserved || 0} bản lưu vết lịch sử)</span>
              <span>•</span>
              <span>🔍 Quét gần nhất: <b>{data.last_scanned_at ? new Date(data.last_scanned_at).toLocaleString("vi-VN") : "Hôm nay"}</b></span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={handleTriggerScan}
              disabled={scanning}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-500/30 transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${scanning ? "animate-spin" : ""}`} />
              {scanning ? "Đang quét Cổng VBPL..." : "Quét & Đối chiếu AI ngay"}
            </button>
          </div>
        </div>
      </div>

      {/* CẢNH BÁO ĐỀ XUẤT THAY ĐỔI LUẬT — CHỈ HIỂN THỊ SAU KHI BẤM QUÉT */}
      {hasScanned && data.proposals && data.proposals.filter(p => p.status === "pending").length === 0 && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3 text-emerald-900 text-xs font-semibold">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>Đã hoàn tất rà soát Cổng VBPL Quốc gia — không có văn bản luật mới nào chưa được phê duyệt.</span>
        </div>
      )}

      {hasScanned && data.proposals && data.proposals.filter(p => p.status === "pending").length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              <span>Phát hiện {data.proposals.filter(p => p.status === "pending").length} thay đổi pháp luật mới cần phê duyệt</span>
            </div>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 font-bold">
              AI Draft Revision
            </span>
          </div>
          <p className="text-xs text-amber-800">
            AI đã phát hiện văn bản mới trên Cổng Quốc gia và phân tích tác động tới quy tắc thẩm định hợp đồng lao động.{" "}
            {isDirector
              ? "Vui lòng rà soát và xác nhận cập nhật vào Rulebook."
              : "Chỉ Giám đốc mới có quyền phê duyệt áp dụng thay đổi luật mới vào hệ thống."}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            {data.proposals.filter(p => p.status === "pending").map((p) => (
              <div key={p.id} className="bg-white rounded-xl border border-amber-200 p-4 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                      {p.source_code}
                    </span>
                    <h4 className="text-xs font-bold text-slate-900 line-clamp-1">{p.detected_title}</h4>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                    p.severity === "high" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                  }`}>
                    {p.severity === "high" ? "Mức độ: Cao" : "Mức độ: Trung bình"}
                  </span>
                </div>

                <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1">
                  <div className="font-semibold text-indigo-950 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> {p.affected_article}
                  </div>
                  <p className="line-clamp-2 italic text-slate-700">“{p.proposed_new_rule}”</p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    onClick={() => setActiveModalProposal(p)}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                  >
                    {isDirector ? "Xem Đối chiếu Thay đổi & Phê duyệt" : "Xem Đối chiếu Thay đổi"} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  {p.detected_source_url && (
                    <a
                      href={p.detected_source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-slate-400 hover:text-blue-600 flex items-center gap-1"
                    >
                      Tra cứu vbpl.vn <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LỊCH SỬ THAY ĐỔI & LƯU VẾT BỘ LUẬT BẤT BIẾN (KHÔNG XÓA VẾT CŨ) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-600" /> Lịch sử Thay đổi &amp; Lưu vết Bộ luật (Bất biến — Không xóa vết cũ)
            </h3>
            <p className="text-xs text-slate-500">
              Mọi thay đổi khi được đồng ý áp dụng đều lưu giữ nguyên vẹn toàn bộ quy tắc cũ song song với quy tắc mới theo từng phiên bản (bảo vệ bằng Trigger cấm UPDATE/DELETE).
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
            <Lock className="w-3 h-3" /> {(data.revisions || []).length} Phiên bản đã lưu vết
          </span>
        </div>

        {(!data.revisions || data.revisions.length === 0) ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Chưa có thay đổi bộ luật nào được phê duyệt. Khi HR/Giám đốc đồng ý áp dụng đề xuất thay đổi luật, toàn bộ quy tắc cũ và mới sẽ được lưu vết vĩnh viễn tại đây.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.revisions.map((rev) => (
              <div key={rev.id} className="p-5 space-y-3 hover:bg-slate-50/60 transition">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-extrabold px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white">
                      {rev.version_label}
                    </span>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                      {rev.source_code}
                    </span>
                    <span className="text-xs font-bold text-slate-900">{rev.affected_article}</span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        rev.action === "applied"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {rev.action === "applied" ? "Đã áp dụng vào Bộ luật" : "Đã ghi nhận bỏ qua"}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Người duyệt: <b className="text-slate-700">{rev.approved_by_name || rev.approved_by_email || "Hệ thống"}</b> •{" "}
                    {new Date(rev.approved_at).toLocaleString("vi-VN")}
                  </div>
                </div>

                {rev.detected_title && (
                  <div className="text-xs text-slate-600 font-medium">{rev.detected_title}</div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Vết quy tắc cũ (Được lưu giữ nguyên vẹn)
                    </span>
                    <p className="text-slate-800 leading-relaxed">{rev.previous_rule_text}</p>
                  </div>
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Quy tắc mới sau điều chỉnh ({rev.version_label})
                    </span>
                    <p className="text-emerald-950 font-medium leading-relaxed">{rev.new_rule_text}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* DANH MỤC VĂN BẢN ĐANG THEO DÕI */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" /> Danh mục Văn bản Pháp luật Quốc gia được Giám sát Liên tục
            </h3>
            <p className="text-xs text-slate-500">
              Cập nhật trực tiếp từ Cổng thông tin điện tử Văn bản quy phạm pháp luật (vbpl.vn)
            </p>
          </div>
          <span className="text-xs px-3 py-1 rounded-full bg-slate-200 text-slate-700 font-semibold font-mono">
            {data.sources.length} Văn bản gốc
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100/75 text-slate-600 font-semibold uppercase tracking-wider text-[11px] border-b border-slate-200">
              <tr>
                <th className="p-3">Số hiệu / Mã</th>
                <th className="p-3">Tên Văn bản Quy phạm</th>
                <th className="p-3">Cơ quan ban hành</th>
                <th className="p-3">Hiệu lực</th>
                <th className="p-3">Tình trạng VBPL</th>
                <th className="p-3">Lần quét gần nhất</th>
                <th className="p-3 text-right">Tra cứu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.sources.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/80 transition">
                  <td className="p-3 font-mono font-bold text-blue-700">{s.code}</td>
                  <td className="p-3 font-semibold text-slate-900 max-w-md">{s.title}</td>
                  <td className="p-3 text-slate-600">{s.issued_by}</td>
                  <td className="p-3 text-slate-600">{s.effective_date}</td>
                  <td className="p-3">
                    {s.current_status === "superseded" || s.current_status === "repealed" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                        Hết hiệu lực (Đã thay thế)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> Còn hiệu lực
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-slate-500 font-mono text-[11px]">
                    {s.last_scanned_at ? new Date(s.last_scanned_at).toLocaleTimeString("vi-VN") : "Hôm nay"}
                  </td>
                  <td className="p-3 text-right">
                    <a
                      href={s.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-blue-600 hover:text-blue-800"
                    >
                      vbpl.vn <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL AI LEGAL DIFF (SO SÁNH THAY ĐỔI & 1-CLICK PHÊ DUYỆT) */}
      {activeModalProposal && typeof document !== "undefined" && createPortal(
        <div
          onClick={() => setActiveModalProposal(null)}
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150 cursor-default"
          >
            <div className="px-6 py-4 bg-gradient-to-r from-indigo-900 to-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-300" />
                <h3 className="font-bold text-sm">Đối Chiếu Thay Đổi Pháp Luật</h3>
              </div>
              <button
                onClick={() => setActiveModalProposal(null)}
                className="text-slate-300 hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                    {activeModalProposal.source_code}
                  </span>
                  <h4 className="font-bold text-slate-900 text-sm mt-1">{activeModalProposal.detected_title}</h4>
                </div>
                <span className="text-xs px-2.5 py-1 rounded font-bold uppercase bg-amber-100 text-amber-900">
                  Điều khoản: {activeModalProposal.affected_article}
                </span>
              </div>

              {/* BẢNG SO SÁNH TRƯỚC VÀ SAU (DIFF TABLE) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-3.5 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-rose-800 block">
                    Quy tắc hiện hành (Cũ)
                  </span>
                  <p className="text-xs text-rose-950 leading-relaxed italic">
                    {activeModalProposal.current_rule_summary}
                  </p>
                </div>

                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 block">
                    Quy tắc đề xuất cập nhật (Mới)
                  </span>
                  <p className="text-xs text-emerald-950 font-medium leading-relaxed">
                    {activeModalProposal.proposed_new_rule}
                  </p>
                </div>
              </div>

              {/* PHÂN TÍCH TÁC ĐỘNG CỦA AI */}
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 space-y-2">
                <h5 className="text-xs font-bold uppercase tracking-wider text-indigo-950 flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-indigo-700" /> Đánh giá Tác động Nghiệp vụ
                </h5>
                <p className="text-xs text-indigo-950 leading-relaxed">
                  {activeModalProposal.ai_analysis}
                </p>
              </div>

              <div className="text-[11px] text-slate-500 italic">
                * Sau khi bấm "Áp dụng", quy tắc mới sẽ lập tức có hiệu lực trong toàn bộ chu trình thẩm định hợp đồng, phụ lục và cảnh báo pháp lý của TalentFlow AI.
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              {isDirector ? (
                <button
                  onClick={() => handleApplyProposal(activeModalProposal.id, "dismiss")}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-200 transition cursor-pointer"
                >
                  Bỏ qua đề xuất này
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-100 px-3 py-1.5 rounded-lg">
                  <Lock className="w-3.5 h-3.5" /> Chỉ Giám đốc mới có quyền phê duyệt luật mới
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveModalProposal(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  Đóng
                </button>
                {isDirector && (
                  <button
                    onClick={() => handleApplyProposal(activeModalProposal.id, "apply")}
                    disabled={actionLoading}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/30 transition cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" /> 1-Click Áp dụng vào Rulebook
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
