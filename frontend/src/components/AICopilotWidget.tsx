"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { ArrowUpRight, Bot, Send, Sparkles, X } from "lucide-react";

interface AICopilotWidgetProps {
  onJumpToEmployee: (empId: string) => void;
}

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  refs?: { id: string; code: string; name: string }[];
  engine?: string;
}

const QUICK_PROMPTS = [
  "Ai sắp hết hạn hợp đồng hoặc thử việc trong 30 ngày tới?",
  "Kiểm tra hồ sơ Nguyễn Minh Anh",
  "Quy định Điều 20 và Điều 25 BLLĐ 2019 như thế nào?",
  "Tổng hợp nhanh tình hình nhân sự hiện tại",
];

export default function AICopilotWidget({ onJumpToEmployee }: AICopilotWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: "Xin chào! Mình là Trợ lý Nhân sự & Pháp lý của TalentFlow AI. Bạn có thể hỏi nhanh về hạn hợp đồng, tra cứu nhân viên hoặc điều khoản Bộ luật Lao động 2019.",
    },
  ]);

  async function askQuestion(qText: string) {
    const clean = qText.trim();
    if (!clean || loading) return;
    setMessages((prev) => [...prev, { role: "user", text: clean }]);
    setInput("");
    setLoading(true);
    try {
      const res = await apiFetch<{
        answer: string;
        referenced_employees: { id: string; code: string; name: string }[];
        ai_engine: string;
      }>("/api/ai/copilot", {
        method: "POST",
        body: JSON.stringify({ question: clean }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.answer,
          refs: res.referenced_employees,
          engine: res.ai_engine,
        },
      ]);
    } catch (e: unknown) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: e instanceof Error ? e.message : "Không thể kết nối Trợ lý AI lúc này.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-3 rounded-full shadow-lg hover:shadow-xl transition font-semibold text-xs cursor-pointer"
        >
          <Sparkles className="w-4 h-4" /> Trợ lý AI Nhân sự & Luật
        </button>
      )}

      {open && (
        <div className="fixed bottom-6 right-6 z-50 w-[380px] max-w-[calc(100vw-2rem)] h-[520px] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-indigo-600 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4" />
              <div>
                <div className="text-xs font-bold leading-none">Trợ lý AI Pháp lý & Nhân sự</div>
                <div className="text-[10px] text-indigo-200 mt-0.5">Truy vấn trực tiếp dữ liệu công ty & BLLĐ 2019</div>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="text-indigo-200 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/60 text-xs">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 whitespace-pre-line leading-relaxed ${
                    m.role === "user"
                      ? "bg-indigo-600 text-white"
                      : "bg-white border border-slate-200 text-slate-800 shadow-2xs"
                  }`}
                >
                  {m.text}
                </div>
                {m.refs && m.refs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {m.refs.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => {
                          onJumpToEmployee(r.id);
                          setOpen(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold text-[11px] cursor-pointer transition"
                      >
                        Mở {r.code} — {r.name} <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="text-xs text-slate-400 italic px-2">Đang đối chiếu dữ liệu hồ sơ & điều luật...</div>
            )}
          </div>

          {/* Gợi ý 1 chạm */}
          <div className="px-3 py-2 border-t border-slate-100 bg-white flex gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((qp, i) => (
              <button
                key={i}
                onClick={() => askQuestion(qp)}
                className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-600 font-medium transition cursor-pointer"
              >
                {qp.length > 32 ? qp.slice(0, 32) + "..." : qp}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askQuestion(input);
            }}
            className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Hỏi tên nhân viên, hạn HĐ hoặc điều luật..."
              className="flex-1 text-xs border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={loading}
              className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
