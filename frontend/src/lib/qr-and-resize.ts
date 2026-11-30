import jsQR from "jsqr";

export interface ExtractedProfile {
  full_name: string;
  national_id: string;
  dob: string;
  gender: string;
  hometown: string;
  permanent_address: string;
  issue_date: string;
  id_expiry_date: string;
  phone: string;
  email: string;
  education: string;
}

function formatDDMMYYYYToISO(ddmmyyyy: string): string {
  const clean = ddmmyyyy.replace(/\D/g, "");
  if (clean.length === 8) {
    return `${clean.slice(4, 8)}-${clean.slice(2, 4)}-${clean.slice(0, 2)}`;
  }
  return "Chưa đủ dữ liệu";
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Decode QR trên ảnh GỐC ở client TRƯỚC khi resize 1600px.
 * Lưu ý: QR CCCD không có chữ ký số -> chỉ trích xuất dữ liệu, không xác thực CCCD thật.
 */
export async function tryDecodeCCCDQR(file: File): Promise<Partial<ExtractedProfile> | null> {
  try {
    const img = await loadImageElement(file);
    const maxQrDim = 1800;
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > maxQrDim || h > maxQrDim) {
      const ratio = Math.min(maxQrDim / w, maxQrDim / h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imgData.data, imgData.width, imgData.height);
    if (!code || !code.data) return null;

    // Chuẩn QR CCCD Việt Nam: CCCD|CMND_cu|HoTen|ddmmyyyy|GioiTinh|DiaChi|NgayCap
    const parts = code.data.split("|");
    if (parts.length >= 6 && /^\d{12}$/.test(parts[0].trim())) {
      return {
        national_id: parts[0].trim(),
        full_name: parts[2]?.trim() || "Chưa đủ dữ liệu",
        dob: formatDDMMYYYYToISO(parts[3] || ""),
        gender: parts[4]?.trim() || "Chưa đủ dữ liệu",
        permanent_address: parts[5]?.trim() || "Chưa đủ dữ liệu",
        issue_date: formatDDMMYYYYToISO(parts[6] || ""),
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resize ảnh về tối đa 1600px và nén JPEG trước khi gửi lên FastAPI /api/ocr.
 */
export async function resizeImageForUpload(file: File, maxDim = 1600): Promise<Blob> {
  const img = await loadImageElement(file);
  let { naturalWidth: w, naturalHeight: h } = img;
  if (w > maxDim || h > maxDim) {
    const ratio = Math.min(maxDim / w, maxDim / h);
    w = Math.round(w * ratio);
    h = Math.round(h * ratio);
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, w, h);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || file), "image/jpeg", 0.85);
  });
}
