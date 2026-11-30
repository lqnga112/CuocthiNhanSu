"use client";

import { useEffect, useState } from "react";
import { Plus, Star, Trash2 } from "lucide-react";

const BANKS = [
  "Vietcombank",
  "Techcombank",
  "MB Bank",
  "BIDV",
  "VietinBank",
  "ACB",
  "VPBank",
  "TPBank",
  "Sacombank",
  "Agribank",
  "HDBank",
  "VIB",
  "MSB",
  "OCB",
  "SHB",
  "Khác",
];

interface BankAccountItem {
  bank: string;
  accountNumber: string;
  isPrimary: boolean;
}

function parseBankAccounts(raw: string): BankAccountItem[] {
  const cleaned = (raw || "").trim();
  if (!cleaned) {
    return [{ bank: "Vietcombank", accountNumber: "", isPrimary: true }];
  }
  const segments = cleaned.split("|").map((s) => s.trim()).filter(Boolean);
  if (segments.length === 0) {
    return [{ bank: "Vietcombank", accountNumber: "", isPrimary: true }];
  }
  return segments.map((seg, idx) => {
    const isPrimary = seg.includes("(Chính)") || (idx === 0 && !segments.some((x) => x.includes("(Chính)")));
    const withoutTag = seg.replace(/\((Chính|Phụ)\)/g, "").trim();
    const dashIdx = withoutTag.indexOf(" - ");
    if (dashIdx > 0) {
      const bankName = withoutTag.slice(0, dashIdx).trim();
      const accNo = withoutTag.slice(dashIdx + 3).trim();
      return {
        bank: BANKS.includes(bankName) ? bankName : "Khác",
        accountNumber: BANKS.includes(bankName) ? accNo : withoutTag,
        isPrimary,
      };
    }
    return { bank: "Khác", accountNumber: withoutTag, isPrimary };
  });
}

function serializeBankAccounts(items: BankAccountItem[]): string {
  const valid = items.filter((item) => item.accountNumber.trim() !== "");
  if (valid.length === 0) return "";
  return valid
    .map((item) => {
      const tag = valid.length > 1 ? (item.isPrimary ? " (Chính)" : " (Phụ)") : "";
      return item.bank === "Khác"
        ? `${item.accountNumber.trim()}${tag}`
        : `${item.bank} - ${item.accountNumber.trim()}${tag}`;
    })
    .join(" | ");
}

interface BankAccountsInputProps {
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
}

/** Cho phép chọn và thêm nhiều tài khoản ngân hàng nhận lương. */
export default function BankAccountsInput({ value, onChange, compact = false }: BankAccountsInputProps) {
  const [items, setItems] = useState<BankAccountItem[]>(() => parseBankAccounts(value));

  useEffect(() => {
    if (value !== serializeBankAccounts(items)) {
      setItems(parseBankAccounts(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (next: BankAccountItem[]) => {
    setItems(next);
    onChange(serializeBankAccounts(next));
  };

  const handleFieldChange = (idx: number, patch: Partial<BankAccountItem>) => {
    commit(items.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleSetPrimary = (idx: number) => {
    commit(items.map((item, i) => ({ ...item, isPrimary: i === idx })));
  };

  const handleAdd = () => {
    setItems((prev) => [...prev, { bank: "Techcombank", accountNumber: "", isPrimary: false }]);
  };

  const handleRemove = (idx: number) => {
    if (items.length <= 1) {
      commit([{ bank: "Vietcombank", accountNumber: "", isPrimary: true }]);
      return;
    }
    const filtered = items.filter((_, i) => i !== idx);
    if (!filtered.some((x) => x.isPrimary) && filtered.length > 0) {
      filtered[0].isPrimary = true;
    }
    commit(filtered);
  };

  return (
    <div className="space-y-2">
      {items.map((item, idx) => (
        <div key={idx} className={`flex flex-wrap sm:flex-nowrap items-center gap-1.5 ${compact ? "text-xs" : "text-sm"}`}>
          <select
            value={item.bank}
            onChange={(e) => handleFieldChange(idx, { bank: e.target.value })}
            className="bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 shrink-0"
          >
            {BANKS.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <input
            value={item.accountNumber}
            onChange={(e) => handleFieldChange(idx, { accountNumber: e.target.value })}
            placeholder="Số tài khoản nhận lương..."
            className="flex-1 min-w-[130px] bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono"
          />
          {items.length > 1 && (
            <button
              type="button"
              onClick={() => handleSetPrimary(idx)}
              title={item.isPrimary ? "Tài khoản chính" : "Đặt làm tài khoản chính"}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer border transition ${
                item.isPrimary
                  ? "bg-amber-50 text-amber-700 border-amber-300"
                  : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Star className={`w-3 h-3 ${item.isPrimary ? "fill-amber-500 text-amber-500" : ""}`} />
              {item.isPrimary ? "Chính" : "Phụ"}
            </button>
          )}
          <button
            type="button"
            onClick={() => handleRemove(idx)}
            title="Xóa tài khoản này"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={handleAdd}
        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" /> Thêm tài khoản nhận lương
      </button>
    </div>
  );
}
