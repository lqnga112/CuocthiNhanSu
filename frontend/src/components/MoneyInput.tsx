"use client";

import { numberToVietnameseWords } from "@/lib/labels";

interface MoneyInputProps {
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  className?: string;
  readOnly?: boolean;
}

/** Ô nhập tiền VNĐ tự động định dạng dấu chấm hàng nghìn và hiển thị đọc bằng chữ. */
export default function MoneyInput({
  value,
  onChange,
  placeholder = "0",
  className = "w-full border border-slate-300 rounded-lg px-3 py-2",
  readOnly = false,
}: MoneyInputProps) {
  const safeNum = Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  const formatted = safeNum > 0 ? safeNum.toLocaleString("vi-VN") : "";
  const words = numberToVietnameseWords(safeNum);

  const handleChange = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    onChange(digits ? Number(digits) : 0);
  };

  return (
    <div>
      <div className="relative">
        <input
          type="text"
          inputMode="numeric"
          value={formatted}
          placeholder={placeholder}
          onChange={(e) => handleChange(e.target.value)}
          readOnly={readOnly}
          className={`${className} pr-12 tabular-nums font-semibold text-slate-900`}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
          VNĐ
        </span>
      </div>
      {words && (
        <p className="mt-1 text-[11.5px] font-medium text-blue-700 leading-snug">
          Bằng chữ: <span className="italic">{words}</span>
        </p>
      )}
    </div>
  );
}
