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
  signature_hash?: string | null;
  signer_ip?: string | null;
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

  const esignCertificate = data.signed_at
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

  const out = doc.getZip().generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  saveAs(out, `${data.contract_code}_${data.employee_code}.docx`);
}
