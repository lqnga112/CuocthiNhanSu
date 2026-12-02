"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, AuthUser } from "@/lib/api";
import MoneyInput from "@/components/MoneyInput";
import { formatVND } from "@/lib/labels";

type Meta = {
  departments: { id: string; name: string }[];
  positions: { id: string; title: string; department_id?: string | null }[];
};

type Offer = {
  id: string;
  full_name: string;
  email: string;
  department_id: string;
  position_id: string;
  department_name: string;
  position_title: string;
  proposed_salary: number;
  reason: string;
  status: "pending" | "returned" | "approved" | "rejected";
  feedback_note: string | null;
  manager_name: string;
  director_name: string | null;
  has_submission: boolean;
};

const initialForm = { full_name: "", email: "", department_id: "", position_id: "", proposed_salary: 0, reason: "" };

export default function CandidateOfferPanel({ user, meta, showToast, onChanged }: {
  user: AuthUser;
  meta: Meta;
  showToast: (message: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [form, setForm] = useState(initialForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [feedbackId, setFeedbackId] = useState<string | null>(null);
  const [feedbackNote, setFeedbackNote] = useState("");
  const [issuedLink, setIssuedLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const rows = await apiFetch<Offer[]>("/api/onboarding/offers");
    setOffers(rows);
  }, []);

  useEffect(() => { void refresh().catch((e) => showToast(e instanceof Error ? e.message : "Không tải được đề xuất ứng viên")); }, [refresh]);

  const deptId = user.department_id || "";
  const positions = meta.positions.filter((p) => !p.department_id || p.department_id === deptId);

  async function saveOffer() {
    if (!form.full_name.trim() || !form.email.trim() || !form.reason.trim() || !form.position_id || form.proposed_salary <= 0) {
      showToast("Nhập đầy đủ họ tên, email, vị trí, lương và lý do đề xuất.");
      return;
    }
    setBusy(true);
    try {
      await apiFetch(editingId ? `/api/onboarding/offers/${editingId}` : "/api/onboarding/offers", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify({ ...form, department_id: deptId }),
      });
      setForm(initialForm);
      setEditingId(null);
      await refresh();
      await onChanged();
      showToast("Đã gửi đề xuất ứng viên lên Ban Giám đốc.");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Không gửi được đề xuất");
    } finally {
      setBusy(false);
    }
  }

  async function decide(offerId: string, decision: "approved" | "returned" | "rejected") {
    if (decision !== "approved" && !feedbackNote.trim()) {
      showToast("Nhập lý do trả lại hoặc từ chối.");
      setFeedbackId(offerId);
      return;
    }
    setBusy(true);
    try {
      const result = await apiFetch<{ magic_link?: string; email_status?: { sent: boolean; note: string } }>(
        `/api/onboarding/offers/${offerId}/decide`,
        { method: "POST", body: JSON.stringify({ decision, feedback_note: feedbackNote }) },
      );
      if (result.magic_link) setIssuedLink(result.magic_link);
      setFeedbackId(null);
      setFeedbackNote("");
      await refresh();
      await onChanged();
      showToast((result.email_status?.note || (decision === "approved" ? "Đã duyệt đề xuất." : "Đã xử lý đề xuất.")).replace(/backend\/\.env/gi, "cấu hình máy chủ email"));
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Không xử lý được đề xuất");
    } finally {
      setBusy(false);
    }
  }

  async function resend(offerId: string) {
    setBusy(true);
    try {
      const result = await apiFetch<{ magic_link: string; email_status: { note: string } }>(`/api/onboarding/offers/${offerId}/resend`, { method: "POST" });
      setIssuedLink(result.magic_link);
      showToast(result.email_status.note.replace(/backend\/\.env/gi, "cấu hình máy chủ email"));
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Không gửi lại được liên kết");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {user.role === "dept_manager" && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="font-semibold text-sm text-slate-900">{editingId ? "Sửa đề xuất bị trả lại" : "Đề xuất ứng viên mới"}</h2>
          <p className="text-xs text-slate-500">Trưởng phòng đề xuất; Giám đốc duyệt lương trước khi hệ thống gửi liên kết tiếp nhận.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label>Phòng ban<input readOnly value={meta.departments.find((d) => d.id === deptId)?.name || "Chưa gán phòng ban"} className="mt-1 w-full border rounded-lg px-3 py-2 bg-slate-50" /></label>
            <label>Họ tên ứng viên *<input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" /></label>
            <label>Email ứng viên *<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" /></label>
            <label>Vị trí *<select value={form.position_id} onChange={(e) => setForm({ ...form, position_id: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 bg-white"><option value="">Chọn vị trí</option>{positions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
            <label>Mức lương đề xuất *<MoneyInput value={form.proposed_salary} onChange={(value) => setForm({ ...form, proposed_salary: value })} className="mt-1 w-full border rounded-lg px-3 py-2" /></label>
            <label>Lý do đề xuất *<textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2" rows={2} /></label>
          </div>
          <div className="flex gap-2">
            <button disabled={busy} onClick={saveOffer} className="bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-50">Gửi Giám đốc duyệt</button>
            {editingId && <button onClick={() => { setEditingId(null); setForm(initialForm); }} className="border px-4 py-2 rounded-lg text-xs">Hủy sửa</button>}
          </div>
        </section>
      )}

      {issuedLink && user.role === "director" && (
        <div className="bg-blue-50 border border-blue-200 p-3 rounded-lg text-xs space-y-2">
          <div>Liên kết vừa phát hành. Nếu email chưa gửi được, sao chép liên kết này để chuyển cho ứng viên.</div>
          <input readOnly value={issuedLink} className="w-full border rounded px-2 py-1 bg-white" />
          <button onClick={() => void navigator.clipboard.writeText(issuedLink)} className="underline font-semibold">Sao chép liên kết</button>
        </div>
      )}

      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-4 bg-slate-50 border-b flex items-center justify-between gap-2">
          <span className="font-semibold text-sm">Đề xuất ứng viên ({offers.length})</span>
          <button onClick={() => void refresh().catch((e) => showToast(e instanceof Error ? e.message : "Không tải được đề xuất"))} className="text-xs text-blue-700 underline">Làm mới</button>
        </div>
        <div className="divide-y">
          {offers.map((offer) => (
            <div key={offer.id} className="p-4 text-xs flex flex-wrap justify-between gap-3">
              <div className="space-y-1">
                <div className="font-bold text-sm">{offer.full_name} <span className="font-normal text-slate-500">({offer.email})</span></div>
                <div>{offer.department_name} • {offer.position_title} • {formatVND(offer.proposed_salary)}</div>
                <div className="text-slate-600">Trưởng phòng: {offer.manager_name} • Lý do: {offer.reason}</div>
                {offer.feedback_note && <div className="text-orange-700">Phản hồi: {offer.feedback_note}</div>}
                <div className="font-semibold text-blue-700">{offer.status === "pending" ? "Chờ Giám đốc duyệt" : offer.status === "returned" ? "Trả lại để sửa" : offer.status === "approved" ? (offer.has_submission ? "Đã nộp hồ sơ" : "Đã duyệt, chờ hồ sơ") : "Đã từ chối"}</div>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {user.role === "dept_manager" && offer.status === "returned" && (
                  <button onClick={() => { setEditingId(offer.id); setForm({ full_name: offer.full_name, email: offer.email, department_id: offer.department_id, position_id: offer.position_id, proposed_salary: Number(offer.proposed_salary), reason: offer.reason }); }} className="border rounded-lg px-3 py-1.5">Sửa đề xuất</button>
                )}
                {user.role === "director" && offer.status === "pending" && (
                  <>
                    <button disabled={busy} onClick={() => void decide(offer.id, "approved")} className="bg-emerald-700 text-white rounded-lg px-3 py-1.5 disabled:opacity-50">Duyệt và gửi liên kết</button>
                    <button disabled={busy} onClick={() => { setFeedbackId(offer.id); setFeedbackNote(""); }} className="border rounded-lg px-3 py-1.5">Trả lại / Từ chối</button>
                  </>
                )}
                {user.role === "director" && offer.status === "approved" && !offer.has_submission && (
                  <button disabled={busy} onClick={() => void resend(offer.id)} className="border rounded-lg px-3 py-1.5 disabled:opacity-50">Gửi lại liên kết</button>
                )}
              </div>
              {feedbackId === offer.id && user.role === "director" && (
                <div className="w-full flex gap-2 items-start">
                  <textarea value={feedbackNote} onChange={(e) => setFeedbackNote(e.target.value)} placeholder="Lý do trả lại hoặc từ chối" className="border rounded-lg px-3 py-2 flex-1" />
                  <button disabled={busy} onClick={() => void decide(offer.id, "returned")} className="border rounded-lg px-3 py-2">Trả lại</button>
                  <button disabled={busy} onClick={() => void decide(offer.id, "rejected")} className="border rounded-lg px-3 py-2 text-red-700">Từ chối</button>
                </div>
              )}
            </div>
          ))}
          {offers.length === 0 && <div className="p-5 text-xs text-slate-500">Chưa có đề xuất ứng viên.</div>}
        </div>
      </section>
    </div>
  );
}
