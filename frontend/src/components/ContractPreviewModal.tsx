"use client";

import { CheckCircle2, FileDown, PenTool, Printer, X, XCircle } from "lucide-react";
import { numberToVietnameseWords } from "@/lib/labels";

export interface A4ContractPreviewData {
  contract_code: string;
  contract_type_label: string;
  employee_code: string;
  full_name: string;
  national_id: string;
  department_name: string;
  position_title: string;
  salary_formatted: string;
  valid_from: string;
  valid_to: string;
  reason: string;
  signed_at?: string | null;
  signature_data_url?: string | null;
  signature_hash?: string | null;
  signer_ip?: string | null;
  sign_declined_at?: string | null;
  sign_decline_reason?: string | null;
  sign_declined_by_name?: string | null;
}

interface ContractDocumentSheetProps {
  data: A4ContractPreviewData;
  canSign?: boolean;
  onSignClick?: () => void;
  canDecline?: boolean;
  onDeclineClick?: () => void;
  embedded?: boolean;
}

/** Bản hiển thị hợp đồng lao động chuẩn A4 dùng trực tiếp trên web và trong modal in. */
export function ContractDocumentSheet({
  data,
  canSign = false,
  onSignClick,
  canDecline = false,
  onDeclineClick,
  embedded = false,
}: ContractDocumentSheetProps) {
  const isAddendum = data.contract_code.startsWith("PL-");
  return (
    <div
      className={
        embedded
          ? "w-full bg-white rounded-xl px-6 py-7 sm:px-10 sm:py-9 text-slate-900 leading-relaxed text-[13.5px] space-y-5 border border-slate-200 shadow-xs"
          : "w-full max-w-3xl bg-white shadow-2xl rounded-b-2xl px-10 py-10 sm:px-14 sm:py-12 text-slate-900 leading-relaxed text-[13.5px] space-y-5 border border-t-0 border-slate-200 print:shadow-none print:border-0"
      }
    >
      <div className="text-center space-y-0.5">
        <div className="font-bold uppercase text-sm tracking-wide">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div className="font-semibold text-[13px]">Độc lập - Tự do - Hạnh phúc</div>
        <div className="w-32 border-b border-slate-400 mx-auto pt-1" />
      </div>

      <div className="text-center pt-2">
        <h2 className="text-xl font-extrabold uppercase tracking-wide text-slate-950">
          {isAddendum ? "PHỤ LỤC HỢP ĐỒNG LAO ĐỘNG" : "HỢP ĐỒNG LAO ĐỘNG"}
        </h2>
        <div className="text-xs italic text-slate-600 mt-1">Số hiệu văn bản: {data.contract_code}</div>
      </div>

      <div className="text-xs italic text-slate-600 space-y-0.5 border-l-2 border-slate-200 pl-3">
        <p>- Căn cứ Bộ luật Lao động nước Cộng hòa xã hội chủ nghĩa Việt Nam số 45/2019/QH14 ngày 20/11/2019;</p>
        <p>- Căn cứ Nghị định số 145/2020/NĐ-CP và sự thỏa thuận tự nguyện của hai bên.</p>
      </div>

      <div className="space-y-2">
        <h4 className="font-bold uppercase text-xs tracking-wider text-indigo-950">Điều 1. Thông tin các bên giao kết</h4>
        <p>
          <b>1. Người sử dụng lao động (Bên A):</b> CÔNG TY CỔ PHẦN GIẢI PHÁP CÔNG NGHỆ TOÀN CẦU (GTS VIỆT NAM)
          <br />
          <span className="text-slate-600">Trụ sở chính: Thành phố Hà Nội, Việt Nam.</span>
        </p>
        <p>
          <b>2. Người lao động (Bên B):</b> <span className="font-bold">{data.full_name}</span> &nbsp;|&nbsp; Mã định danh NV:{" "}
          <b>{data.employee_code}</b>
          <br />
          <span className="text-slate-700">
            Số Căn cước công dân: <b>{data.national_id}</b> &nbsp;|&nbsp; Đơn vị: <b>{data.department_name}</b>
          </span>
        </p>
      </div>

      <div className="space-y-1.5">
        <h4 className="font-bold uppercase text-xs tracking-wider text-indigo-950">
          Điều 2. Loại hợp đồng, công việc và thời hạn hiệu lực
        </h4>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            Hình thức giao kết: <b>{data.contract_type_label}</b>
          </li>
          <li>
            Chức danh chuyên môn / Vị trí công tác: <b>{data.position_title}</b>
          </li>
          <li>
            Thời hạn hiệu lực: Từ ngày <b>{data.valid_from}</b> đến ngày <b>{data.valid_to}</b>
          </li>
        </ul>
      </div>

      <div className="space-y-1.5">
        <h4 className="font-bold uppercase text-xs tracking-wider text-indigo-950">
          Điều 3. Tiền lương, chế độ đãi ngộ và bảo hiểm
        </h4>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            Mức lương chính thỏa thuận: <b className="text-slate-950">{data.salary_formatted} / tháng</b>
            {!String(data.salary_formatted || "").includes("*") && (() => {
              const digits = Number(String(data.salary_formatted || "").replace(/\D/g, ""));
              const words = digits > 0 ? numberToVietnameseWords(digits) : "";
              return words ? <span className="text-slate-600 italic"> (Bằng chữ: {words})</span> : null;
            })()}
            .
          </li>
          <li>
            Chế độ BHXH, BHYT, BHTN, thời giờ làm việc và nghỉ ngơi thực hiện theo quy định của Bộ luật Lao động 45/2019/QH14 và Nội quy lao động Công ty.
          </li>
        </ul>
      </div>

      <div className="space-y-1.5">
        <h4 className="font-bold uppercase text-xs tracking-wider text-indigo-950">Điều 4. Điều khoản thi hành</h4>
        <p>
          Căn cứ / Ghi chú nghiệp vụ: <i>{data.reason || "Theo thỏa thuận giao kết lao động giữa hai bên."}</i>
        </p>
      </div>

      {/* Khung chữ ký 2 cột */}
      <div className="grid grid-cols-2 gap-6 pt-6 text-center">
        <div className="space-y-1.5">
          <div className="font-bold text-xs uppercase">ĐẠI DIỆN NGƯỜI SỬ DỤNG LAO ĐỘNG</div>
          <div className="text-[11px] text-slate-500 italic">(Ký, ghi rõ họ tên và đóng dấu)</div>
          <div className="h-24 flex items-center justify-center">
            <svg viewBox="0 0 220 96" className="h-24 w-auto select-none" aria-label="Con dấu và chữ ký Giám đốc GTS Việt Nam">
              <circle cx="72" cy="48" r="40" fill="none" stroke="#be123c" strokeWidth="2.5" opacity="0.88" />
              <circle cx="72" cy="48" r="34" fill="none" stroke="#be123c" strokeWidth="1" opacity="0.75" />
              <text x="72" y="34" textAnchor="middle" fill="#be123c" fontSize="6.5" fontWeight="700" letterSpacing="0.4">
                CÔNG TY CỔ PHẦN
              </text>
              <text x="72" y="48" textAnchor="middle" fill="#be123c" fontSize="8" fontWeight="800">
                GTS VIỆT NAM
              </text>
              <text x="72" y="61" textAnchor="middle" fill="#be123c" fontSize="6" fontWeight="600">
                MST: 0108999888
              </text>
              <text x="72" y="72" textAnchor="middle" fill="#be123c" fontSize="5.5" fontWeight="600">
                TP. HÀ NỘI
              </text>
              <path
                d="M95 58 C110 24, 126 70, 140 42 C148 28, 154 64, 168 46 C176 36, 186 52, 206 44"
                fill="none"
                stroke="#1e3a8a"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M112 66 Q155 60 198 64"
                fill="none"
                stroke="#1e3a8a"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.8"
              />
            </svg>
          </div>
          <div className="font-semibold text-xs">Nguyễn Thanh Tùng (Giám đốc)</div>
        </div>

        <div className="space-y-1.5">
          <div className="font-bold text-xs uppercase">NGƯỜI LAO ĐỘNG</div>
          <div className="text-[11px] text-slate-500 italic">(Ký xác nhận điện tử hoặc ký tươi)</div>
          <div className="h-24 flex items-center justify-center">
            {data.signature_data_url ? (
              <img src={data.signature_data_url} alt="Chữ ký NLĐ" className="max-h-20 object-contain" />
            ) : data.sign_declined_at ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3 py-1.5 rounded-lg">
                <XCircle className="w-3.5 h-3.5" /> Đã từ chối ký
              </span>
            ) : (canSign && onSignClick) || (canDecline && onDeclineClick) ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {canSign && onSignClick && (
                  <button
                    type="button"
                    onClick={onSignClick}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg cursor-pointer transition shadow-xs"
                  >
                    <PenTool className="w-3.5 h-3.5" /> Ký Hợp đồng Điện tử
                  </button>
                )}
                {canDecline && onDeclineClick && (
                  <button
                    type="button"
                    onClick={onDeclineClick}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-3 py-2 rounded-lg cursor-pointer transition"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Từ chối ký
                  </button>
                )}
              </div>
            ) : (
              <span className="text-xs text-slate-400 italic">Chờ người lao động ký điện tử</span>
            )}
          </div>
          <div className="font-semibold text-xs">{data.full_name}</div>
        </div>
      </div>

      {/* Khối chứng thực SHA-256 dưới chân trang A4 */}
      <div className="mt-6 pt-4 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
        {data.signed_at ? (
          <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Đã ký xác thực lúc {new Date(data.signed_at).toLocaleString("vi-VN")} • IP: {data.signer_ip || "Nội bộ"} • SHA-256:{" "}
              <code className="font-mono">{data.signature_hash}</code>
            </span>
          </div>
        ) : data.sign_declined_at ? (
          <div className="flex items-center gap-1.5 text-red-700 font-medium">
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Từ chối ký lúc {new Date(data.sign_declined_at).toLocaleString("vi-VN")}
              {data.sign_declined_by_name ? ` bởi ${data.sign_declined_by_name}` : ""} • Lý do: <b>{data.sign_decline_reason}</b>
            </span>
          </div>
        ) : (
          <span>Trạng thái chứng thực: Đã đóng dấu Công ty GTS Việt Nam • Chờ Người lao động ký xác nhận điện tử.</span>
        )}
      </div>
    </div>
  );
}

interface ContractPreviewModalProps {
  data: A4ContractPreviewData;
  onClose: () => void;
  onDownloadDocx: (includeSignatures: boolean) => Promise<void>;
  canSign?: boolean;
  onSignClick?: () => void;
  canDecline?: boolean;
  onDeclineClick?: () => void;
}

export default function ContractPreviewModal({
  data,
  onClose,
  onDownloadDocx,
  canSign = false,
  onSignClick,
  canDecline = false,
  onDeclineClick,
}: ContractPreviewModalProps) {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col items-center p-4 overflow-y-auto cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl cursor-default"
      >
        {/* Top Action Toolbar */}
        <div className="w-full bg-slate-900 text-white rounded-t-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10 print:hidden">
          <div className="text-sm font-semibold">
            Xem trước Văn bản Chuẩn A4 — <span className="text-indigo-300">{data.contract_code}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5" /> In / Xuất PDF
            </button>
            <button
              onClick={() => onDownloadDocx(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold cursor-pointer transition"
            >
              <FileDown className="w-3.5 h-3.5" /> Tải .docx (Có chữ ký)
            </button>
            <button
              onClick={() => onDownloadDocx(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold cursor-pointer transition"
            >
              <FileDown className="w-3.5 h-3.5" /> Tải .docx (Không chữ ký)
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* A4 Document Sheet */}
        <ContractDocumentSheet
          data={data}
          canSign={canSign}
          onSignClick={onSignClick}
          canDecline={canDecline}
          onDeclineClick={onDeclineClick}
        />
      </div>
    </div>
  );
}
