"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser, Lock, PenTool, ShieldCheck, X } from "lucide-react";

interface SignatureModalProps {
  contractCode: string;
  employeeName: string;
  onClose: () => void;
  onConfirmSign: (password: string, signatureDataUrl: string) => Promise<void>;
}

export default function SignatureModal({
  contractCode,
  employeeName,
  onClose,
  onConfirmSign,
}: SignatureModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, []);

  function getPoint(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if ("touches" in e) {
      const t = e.touches[0];
      return { x: (t.clientX - rect.left) * scaleX, y: (t.clientY - rect.top) * scaleY };
    }
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  }

  function startDraw(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    e.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    setDrawing(true);
  }

  function moveDraw(e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    e.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = getPoint(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasStroke(true);
  }

  function endDraw() {
    setDrawing(false);
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  }

  function drawPresetSignature() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.fillStyle = "#1e3a8a";
    ctx.font = "italic 600 36px 'Segoe Script', 'Brush Script MT', Georgia, cursive, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(employeeName || "Chữ ký điện tử", canvas.width / 2, canvas.height / 2 - 6);
    ctx.strokeStyle = "#1e3a8a";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(canvas.width * 0.22, canvas.height * 0.68);
    ctx.quadraticCurveTo(canvas.width * 0.5, canvas.height * 0.6, canvas.width * 0.78, canvas.height * 0.67);
    ctx.stroke();
    ctx.restore();
    setHasStroke(true);
    setErr(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!hasStroke) {
      setErr("Vui lòng ký chữ ký tay trực tiếp vào khung trắng bên trên.");
      return;
    }
    if (!password.trim()) {
      setErr("Vui lòng nhập mật khẩu đăng nhập của bạn để xác thực danh tính.");
      return;
    }
    const dataUrl = canvasRef.current?.toDataURL("image/png") || "";
    setSubmitting(true);
    try {
      await onConfirmSign(password, dataUrl);
      onClose();
    } catch (ex: unknown) {
      setErr(ex instanceof Error ? ex.message : "Không thể xác thực ký hợp đồng");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 flex items-center gap-2 text-base">
              <PenTool className="w-4 h-4 text-emerald-600" /> Ký Xác thực Hợp đồng Điện tử ({contractCode})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Người lao động: <b>{employeeName}</b> • Niêm phong toàn vẹn bằng thuật toán băm SHA-256
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
            <span className="font-semibold text-slate-700">1. Ký chữ ký tay hoặc chọn chữ ký mẫu *</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={drawPresetSignature}
                className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5" /> Tạo chữ ký mẫu theo tên
              </button>
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-red-600 font-medium cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" /> Xóa ký lại
              </button>
            </div>
          </div>
          <div className="border-2 border-dashed border-slate-300 rounded-xl overflow-hidden bg-white">
            <canvas
              ref={canvasRef}
              width={520}
              height={170}
              onMouseDown={startDraw}
              onMouseMove={moveDraw}
              onMouseUp={endDraw}
              onMouseLeave={endDraw}
              onTouchStart={startDraw}
              onTouchMove={moveDraw}
              onTouchEnd={endDraw}
              className="w-full h-40 touch-none cursor-crosshair block"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-blue-600" /> 2. Nhập mật khẩu đăng nhập để xác nhận danh tính *
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu tài khoản của bạn..."
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
          />
        </div>

        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>
            Bằng việc xác nhận, hệ thống ghi nhận chữ ký tay, địa chỉ IP thiết bị và mã băm SHA-256 của toàn bộ điều khoản hợp đồng vào Nhật ký Kiểm toán bất biến.
          </span>
        </div>

        {err && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {submitting ? "Đang niêm phong chữ ký..." : "Xác nhận Ký Hợp đồng"}
          </button>
        </div>
      </form>
    </div>
  );
}
