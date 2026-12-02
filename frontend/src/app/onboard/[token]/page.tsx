"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { API_URL } from "@/lib/api";
import { EXTRACTION_SOURCE_LABELS } from "@/lib/labels";
import { resizeImageForUpload, tryDecodeCCCDQR, ExtractedProfile } from "@/lib/qr-and-resize";
import { CheckCircle2, FileUp, QrCode, Sparkles, AlertTriangle, Edit3, ShieldCheck, Trash2, FileText } from "lucide-react";
import BankAccountsInput from "@/components/BankAccountsInput";

const HR_DOC_TYPES = [
  { key: "health_cert", label: "Giấy khám sức khỏe" },
  { key: "resume_cv", label: "Sơ yếu lý lịch" },
  { key: "degree_cert", label: "Bằng cấp / Chứng chỉ" },
  { key: "residence_info", label: "Thông tin cư trú (CT07 / VNeID)" },
] as const;

const EMPTY_FORM: ExtractedProfile = {
  full_name: "",
  national_id: "",
  dob: "",
  gender: "Nam",
  hometown: "",
  permanent_address: "",
  issue_date: "",
  id_expiry_date: "",
  phone: "",
  email: "",
  education: "",
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export default function MagicLinkOnboardPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [verifying, setVerifying] = useState(true);
  const [tokenInfo, setTokenInfo] = useState<{ email: string; candidate_name?: string; department_name: string; position_title: string } | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [attachmentMeta, setAttachmentMeta] = useState<{ filename: string; mime: string; dataB64: string } | null>(null);
  const [source, setSource] = useState<"qr" | "gemini" | "manual">("manual");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [scanning, setScanning] = useState(false);
  const [form, setForm] = useState<ExtractedProfile>(EMPTY_FORM);
  const [bankAccount, setBankAccount] = useState("");
  const [hrDocs, setHrDocs] = useState<Record<string, { filename: string; mime: string; data_b64: string }>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/onboarding/verify/${token}`)
      .then(async (r) => {
        if (!r.ok) {
          const e = await r.json().catch(() => ({ detail: "Liên kết tiếp nhận không hợp lệ" }));
          throw new Error(e.detail);
        }
        return r.json();
      })
      .then((d) => {
        setTokenInfo(d);
        setForm((prev) => ({ ...prev, email: d.email || "", full_name: d.candidate_name || prev.full_name }));
      })
      .catch((e) => setTokenError(e.message))
      .finally(() => setVerifying(false));
  }, [token]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPreviewUrl(URL.createObjectURL(file));
    setScanning(true);
    setStatusMsg("Đang quét mã QR trực tiếp trên thiết bị của bạn...");

    // Chuẩn bị tệp nén an toàn 1 lần (1024px) dùng chung cho cả OCR và đính kèm HR
    let optimizedBlob: Blob = file;
    try {
      if (file.type.startsWith("image/")) {
        optimizedBlob = await resizeImageForUpload(file, 1024);
        const b64 = await blobToBase64(optimizedBlob);
        setAttachmentMeta({ filename: file.name, mime: "image/jpeg", dataB64: b64 });
      } else if (file.size <= 3_500_000) {
        const b64 = await blobToBase64(file);
        setAttachmentMeta({ filename: file.name, mime: file.type || "application/pdf", dataB64: b64 });
      }
    } catch {
      // Bỏ qua nếu không nén được ảnh
    }

    // 1. Decode QR trên ảnh gốc (giới hạn 1800px tránh đơ trình duyệt)
    const qrData = await tryDecodeCCCDQR(file);
    if (qrData && qrData.national_id) {
      setSource("qr");
      setForm((prev) => ({
        ...prev,
        ...qrData,
        email: prev.email || tokenInfo?.email || "",
      }));
      setStatusMsg("Đã trích xuất chính xác từ mã QR CCCD. Vui lòng rà soát lại và bổ sung SĐT / Ngân hàng trước khi gửi.");
      setScanning(false);
      return;
    }

    // 2. Fallback: Gọi Gemini Flash Lite với ảnh đã nén 1024px để nhận diện nhanh (~2s)
    setStatusMsg("Đang nhận diện thông tin CCCD bằng AI...");
    try {
      const fd = new FormData();
      fd.append("file", optimizedBlob, file.name || "document.jpg");
      fd.append("is_demo_sample", "false");
      fd.append("magic_token", token);
      const res = await fetch(`${API_URL}/api/ocr`, { method: "POST", body: fd });
      const json = await res.json();
      if (json.data) {
        setSource(json.extraction_source || "gemini");
        setForm((prev) => ({
          ...prev,
          full_name: json.data.full_name !== "Chưa đủ dữ liệu" ? json.data.full_name : prev.full_name,
          national_id: json.data.national_id !== "Chưa đủ dữ liệu" ? json.data.national_id : prev.national_id,
          dob: json.data.dob !== "Chưa đủ dữ liệu" ? json.data.dob : prev.dob,
          gender: json.data.gender !== "Chưa đủ dữ liệu" ? json.data.gender : prev.gender,
          hometown: json.data.hometown !== "Chưa đủ dữ liệu" ? json.data.hometown : prev.hometown,
          permanent_address: json.data.permanent_address !== "Chưa đủ dữ liệu" ? json.data.permanent_address : prev.permanent_address,
          issue_date: json.data.issue_date !== "Chưa đủ dữ liệu" ? json.data.issue_date : prev.issue_date,
          phone: json.data.phone !== "Chưa đủ dữ liệu" ? json.data.phone : prev.phone,
          education: json.data.education !== "Chưa đủ dữ liệu" ? json.data.education : prev.education,
        }));
      }
      if (json.validation && !json.validation.is_valid) {
        setStatusMsg(`Lưu ý kiểm tra định dạng CCCD: ${json.validation.errors.join(" ")}`);
      } else if (json.warning) {
        setSource("manual");
        setStatusMsg(json.warning);
      } else {
        setStatusMsg("Hệ thống AI đã điền tự động thông tin. Vui lòng kiểm tra kỹ trước khi xác nhận nộp.");
      }
    } catch {
      setSource("manual");
      setStatusMsg("Hệ thống trích xuất tự động đang bận. Vui lòng điền thông tin trực tiếp ở biểu mẫu bên phải.");
    } finally {
      setScanning(false);
    }
  }

  async function handleHrDocSelect(docKey: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.type.startsWith("image/")) {
        const compressed = await resizeImageForUpload(file, 1024);
        const b64 = await blobToBase64(compressed);
        setHrDocs((prev) => ({ ...prev, [docKey]: { filename: file.name, mime: "image/jpeg", data_b64: b64 } }));
      } else if (file.size <= 3_500_000) {
        const b64 = await blobToBase64(file);
        setHrDocs((prev) => ({
          ...prev,
          [docKey]: { filename: file.name, mime: file.type || "application/pdf", data_b64: b64 },
        }));
      } else {
        setSubmitError("Tệp hồ sơ PDF vượt quá 3.5MB.");
      }
    } catch {
      setSubmitError("Không đọc được tệp hồ sơ đã chọn.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    const hrDocumentsPayload = HR_DOC_TYPES.filter((d) => hrDocs[d.key]).map((d) => ({
      doc_type: d.key,
      label: d.label,
      filename: hrDocs[d.key].filename,
      mime: hrDocs[d.key].mime,
      data_b64: hrDocs[d.key].data_b64,
    }));
    try {
      const res = await fetch(`${API_URL}/api/onboarding/submit/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          bank_account: bankAccount,
          extraction_source: source,
          attachment_filename: attachmentMeta?.filename || null,
          attachment_mime: attachmentMeta?.mime || null,
          attachment_data_b64: attachmentMeta?.dataB64 || null,
          hr_documents: hrDocumentsPayload,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Lỗi gửi hồ sơ" }));
        throw new Error(err.detail);
      }
      setSubmitted(true);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Lỗi gửi hồ sơ");
    }
  }

  if (verifying) return <div className="p-10 text-center text-slate-600">Đang xác thực liên kết bảo mật...</div>;
  if (tokenError) {
    return (
      <div className="max-w-lg mx-auto mt-16 p-6 bg-red-50 border border-red-200 rounded-xl text-red-800">
        <AlertTriangle className="w-6 h-6 mb-2" />
        <h2 className="font-bold text-lg">Liên kết tiếp nhận không khả dụng</h2>
        <p className="text-sm mt-1">{tokenError}</p>
      </div>
    );
  }
  if (submitted) {
    return (
      <div className="max-w-lg mx-auto mt-16 p-8 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-3">
        <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
        <h2 className="font-bold text-xl text-emerald-900">Đã nộp hồ sơ tiếp nhận thành công!</h2>
        <p className="text-sm text-emerald-800">
          Bộ phận Nhân sự GTS Việt Nam sẽ đối chiếu và phê duyệt hồ sơ của bạn. Ngay khi được duyệt, hệ thống sẽ tự động phát hành <b>Hợp đồng thử việc</b> và gửi <b>Tài khoản đăng nhập nội bộ</b> qua email của bạn.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="bg-slate-900 text-white p-5 rounded-2xl mb-6 flex flex-wrap justify-between items-center gap-3">
        <div>
          <p className="text-xs text-blue-400 font-semibold uppercase">GTS Việt Nam — Cổng Tiếp nhận Nhân sự Mới</p>
          <h1 className="text-xl font-bold mt-1">Khai báo & Xác nhận Hồ sơ Nhân sự</h1>
          <p className="text-sm text-slate-300 mt-1">
            Phòng ban: <span className="font-semibold text-white">{tokenInfo?.department_name}</span> • Vị trí:{" "}
            <span className="font-semibold text-white">{tokenInfo?.position_title}</span>
          </p>
        </div>
        <span className="text-xs bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" /> Liên kết bảo mật 1 lần (Tuân thủ Luật BVDLCN 91/2025)
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div>
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <FileUp className="w-5 h-5 text-blue-600" /> Bước 1: Tải ảnh Căn cước công dân / Hồ sơ
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Hệ thống ưu tiên giải mã QR trực tiếp trên trình duyệt; trường hợp ảnh mờ mới sử dụng AI. Ảnh gốc được xóa tự động ngay sau khi HR đối chiếu xong.
            </p>
          </div>
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-blue-300 rounded-xl p-6 cursor-pointer hover:bg-blue-50 transition">
            <QrCode className="w-8 h-8 text-blue-600 mb-2" />
            <span className="text-sm font-semibold text-slate-700">Chọn ảnh CCCD rõ nét hoặc tệp PDF</span>
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleFileSelect} />
          </label>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2">
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
              <span>{scanning ? "Đang xử lý... " : ""}{statusMsg}</span>
            </div>
          )}

          {previewUrl && (
            <div className="border rounded-xl overflow-hidden bg-slate-100">
              <img src={previewUrl} alt="Xem trước tài liệu" className="max-h-72 mx-auto object-contain" />
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3.5">
          <div className="flex justify-between items-center">
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-emerald-600" /> Bước 2: Rà soát & Cam kết thông tin
            </h2>
            <span className="text-xs px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
              Phương thức: {EXTRACTION_SOURCE_LABELS[source] || "Nhập thủ công"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Họ và tên khai sinh *</label>
              <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2" placeholder="NGUYỄN VĂN A" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Số CCCD (12 chữ số) *</label>
              <input required value={form.national_id} onChange={(e) => setForm({ ...form, national_id: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2" placeholder="001099000123" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Ngày sinh</label>
              <input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Giới tính</label>
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2">
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Số điện thoại liên hệ *</label>
              <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2" placeholder="0912345678" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Địa chỉ thường trú *</label>
              <input required value={form.permanent_address} onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email nhận tài khoản *</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3 py-2" />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Tài khoản nhận lương (Chọn nhiều tài khoản)</label>
              <BankAccountsInput value={bankAccount} onChange={setBankAccount} />
            </div>
          </div>

          {/* Bước 3: Tải hồ sơ nhân sự bổ sung */}
          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600" /> Bước 3: Tải hồ sơ nhân sự bổ sung
              </h3>
              <span className="text-[11px] text-slate-500">
                Đã tải {Object.keys(hrDocs).length}/{HR_DOC_TYPES.length} mục
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {HR_DOC_TYPES.map((doc) => {
                const uploaded = hrDocs[doc.key];
                return (
                  <div
                    key={doc.key}
                    className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                      uploaded ? "bg-emerald-50/70 border-emerald-300" : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800">{doc.label}</div>
                      {uploaded ? (
                        <div className="text-[11px] text-emerald-700 truncate font-medium">✓ {uploaded.filename}</div>
                      ) : (
                        <div className="text-[11px] text-slate-400">Ảnh hoặc PDF (≤3.5MB)</div>
                      )}
                    </div>
                    {uploaded ? (
                      <button
                        type="button"
                        onClick={() =>
                          setHrDocs((prev) => {
                            const next = { ...prev };
                            delete next[doc.key];
                            return next;
                          })
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                        title="Xóa tệp"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <label className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-blue-50 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0">
                        Tải lên
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) => handleHrDocSelect(doc.key, e)}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {submitError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">{submitError}</div>
          )}

          <button type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 rounded-xl transition cursor-pointer">
            Xác nhận thông tin & Nộp Hồ sơ Nhân sự
          </button>
        </form>
      </div>
    </div>
  );
}
