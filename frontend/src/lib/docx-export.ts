import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { saveAs } from "file-saver";

export interface ContractDocxData {
  contract_code: string;
  employee_code: string;
  full_name: string;
  national_id: string;
  position_title: string;
  contract_type_label: string;
  salary_formatted: string;
  valid_from: string;
  valid_to: string;
  reason: string;
  signed_at?: string | null;
  signature_data_url?: string | null;
  signature_hash?: string | null;
  signer_ip?: string | null;
  include_signatures?: boolean;
}

/** Vẽ con dấu đen Công ty GTS Việt Nam + chữ ký Giám đốc ra PNG bytes để chèn vào Word. */
function renderCompanySealPngBytes(): Uint8Array {
  const canvas = document.createElement("canvas");
  canvas.width = 440;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new Uint8Array();

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Vòng tròn con dấu đen
  const cx = 144;
  const cy = 96;
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 80, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#111827";
  ctx.textAlign = "center";
  ctx.font = "bold 13px Arial";
  ctx.fillText("CÔNG TY CỔ PHẦN", cx, cy - 28);
  ctx.font = "bold 16px Arial";
  ctx.fillText("GTS VIỆT NAM", cx, cy + 2);
  ctx.font = "bold 12px Arial";
  ctx.fillText("MST: 0108999888", cx, cy + 26);
  ctx.font = "bold 11px Arial";
  ctx.fillText("TP. HÀ NỘI", cx, cy + 48);

  // Chữ ký xanh của Giám đốc
  ctx.strokeStyle = "#1e3a8a";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(190, 116);
  ctx.bezierCurveTo(220, 48, 252, 140, 280, 84);
  ctx.bezierCurveTo(296, 56, 308, 128, 336, 92);
  ctx.bezierCurveTo(352, 72, 372, 104, 412, 88);
  ctx.stroke();

  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(224, 132);
  ctx.quadraticCurveTo(310, 120, 396, 128);
  ctx.stroke();

  const dataUrl = canvas.toDataURL("image/png");
  return base64DataUrlToBytes(dataUrl);
}

function base64DataUrlToBytes(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf("base64,");
  if (idx === -1) return new Uint8Array();
  const b64 = dataUrl.slice(idx + 7);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function buildDrawingXml(rId: string, docPrId: number, name: string, cxEmu: number, cyEmu: number): string {
  return (
    `<w:drawing>` +
    `<wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
    `<wp:extent cx="${cxEmu}" cy="${cyEmu}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${docPrId}" name="${name}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic>` +
    `</a:graphicData>` +
    `</a:graphic>` +
    `</wp:inline>` +
    `</w:drawing>`
  );
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function exportContractDocx(data: ContractDocxData) {
  const res = await fetch("/templates/gts_contract_template.docx");
  if (!res.ok) {
    throw new Error("Không tải được biểu mẫu Hợp đồng chuẩn GTS");
  }
  const arrayBuffer = await res.arrayBuffer();
  const zip = new PizZip(arrayBuffer);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
  });

  const includeSignatures = data.include_signatures !== false;

  const esignCertificate = !includeSignatures
    ? "Bản in đã đóng dấu & chữ ký Công ty GTS Việt Nam — Chờ Người lao động ký tươi trực tiếp."
    : data.signed_at
    ? `Đã xác thực chữ ký điện tử của ${data.full_name} (${data.employee_code}) vào lúc ${new Date(
        data.signed_at
      ).toLocaleString("vi-VN")} | IP thiết bị: ${data.signer_ip || "Nội bộ"} | Mã băm toàn vẹn SHA-256: ${
        data.signature_hash || "Đã xác thực"
      }`
    : "Chưa ký xác nhận điện tử trên hệ thống — Phục vụ rà soát hoặc ký tươi trực tiếp.";

  doc.render({
    contract_code: data.contract_code || "Chưa cấp mã",
    employee_code: data.employee_code || "",
    full_name: data.full_name || "",
    national_id: data.national_id || "",
    position_title: data.position_title || "",
    contract_type_label: data.contract_type_label || "",
    salary_formatted: data.salary_formatted || "",
    valid_from: data.valid_from || "",
    valid_to: data.valid_to || "Không xác định thời hạn",
    reason: data.reason || "Theo thỏa thuận giao kết lao động",
    esign_certificate: esignCertificate,
  });

  const renderedZip = doc.getZip();

  // Luôn chèn con dấu & chữ ký Công ty; chỉ chèn chữ ký điện tử nhân viên khi includeSignatures = true
  try {
    const contentTypesFile = renderedZip.file("[Content_Types].xml");
    const relsFile = renderedZip.file("word/_rels/document.xml.rels");
    const docFile = renderedZip.file("word/document.xml");

    if (contentTypesFile && relsFile && docFile) {
      let contentTypes = contentTypesFile.asText();
      if (!contentTypes.includes('Extension="png"')) {
        contentTypes = contentTypes.replace(
          "</Types>",
          '<Default Extension="png" ContentType="image/png"/></Types>'
        );
        renderedZip.file("[Content_Types].xml", contentTypes);
      }

      let relsXml = relsFile.asText();
      let docXml = docFile.asText();

      const sealBytes = renderCompanySealPngBytes();
      if (sealBytes.length > 0) {
        renderedZip.file("word/media/company_seal.png", sealBytes);
        relsXml = relsXml.replace(
          "</Relationships>",
          '<Relationship Id="rIdCompanySeal" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/company_seal.png"/></Relationships>'
        );
        const sealDrawing = buildDrawingXml("rIdCompanySeal", 901, "CompanySeal", 1650000, 720000);
        docXml = docXml.replace(
          "<w:br/><w:br/><w:br/><w:t>CÔNG TY CP GIẢI PHÁP CÔNG NGHỆ TOÀN CẦU (GTS)</w:t>",
          `${sealDrawing}<w:br/><w:t>Nguyễn Thanh Tùng (Giám đốc) — GTS</w:t>`
        );
      }

      if (includeSignatures && data.signature_data_url && data.signature_data_url.includes("base64,")) {
        const empSigBytes = base64DataUrlToBytes(data.signature_data_url);
        if (empSigBytes.length > 0) {
          renderedZip.file("word/media/emp_sig.png", empSigBytes);
          relsXml = relsXml.replace(
            "</Relationships>",
            '<Relationship Id="rIdEmpSig" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/emp_sig.png"/></Relationships>'
          );
          const empSigDrawing = buildDrawingXml("rIdEmpSig", 902, "EmployeeSignature", 1500000, 560000);
          const escapedName = escapeXml(data.full_name || "");
          const tblEnd = docXml.lastIndexOf("</w:tbl>");
          const searchBefore = tblEnd !== -1 ? tblEnd : docXml.length;
          const sigIdx = escapedName ? docXml.lastIndexOf(escapedName, searchBefore) : -1;
          if (sigIdx !== -1) {
            const runStart = docXml.lastIndexOf("<w:r", sigIdx);
            if (runStart !== -1) {
              docXml =
                docXml.slice(0, runStart) +
                `<w:r>${empSigDrawing}<w:br/></w:r>` +
                docXml.slice(runStart);
            }
          }
        }
      }

      renderedZip.file("word/_rels/document.xml.rels", relsXml);
      renderedZip.file("word/document.xml", docXml);
    }
  } catch {
    // Nếu không chèn được ảnh thì vẫn xuất file Word đầy đủ văn bản
  }

  const out = renderedZip.generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const suffix = includeSignatures ? "_co_chu_ky" : "_khong_chu_ky";
  saveAs(out, `${data.contract_code}_${data.employee_code}${suffix}.docx`);
}
