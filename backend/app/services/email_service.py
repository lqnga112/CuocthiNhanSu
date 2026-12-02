from email.header import Header
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr
import smtplib
import httpx
from app.config import settings


def send_system_email(to_email: str, subject: str, html_body: str) -> dict[str, str | bool]:
    """
    Gửi email nghiệp vụ thật:
    1. Ưu tiên Gmail SMTP / Enterprise SMTP chuẩn TLS (gửi được tới mọi địa chỉ email thật của ứng viên / BGK).
    2. Dự phòng Resend API nếu có cấu hình.
    3. Nếu chưa điền thông tin SMTP, trả trạng thái rõ ràng để HR sao chép liên kết gửi trực tiếp.
    """
    if settings.smtp_user and settings.smtp_password:
        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = str(Header(subject, "utf-8"))
            msg["From"] = formataddr((str(Header(settings.smtp_from_name, "utf-8")), settings.smtp_user))
            msg["To"] = to_email
            msg.attach(MIMEText(html_body, "html", "utf-8"))

            if settings.smtp_port == 465:
                with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, local_hostname="localhost", timeout=15) as server:
                    server.ehlo("localhost")
                    server.login(settings.smtp_user, settings.smtp_password)
                    server.sendmail(settings.smtp_user, [to_email], msg.as_string())
            else:
                with smtplib.SMTP(settings.smtp_host, settings.smtp_port, local_hostname="localhost", timeout=15) as server:
                    server.ehlo("localhost")
                    server.starttls()
                    server.ehlo("localhost")
                    server.login(settings.smtp_user, settings.smtp_password)
                    server.sendmail(settings.smtp_user, [to_email], msg.as_string())
            return {"sent": True, "provider": "smtp", "note": f"Đã gửi email trực tiếp tới {to_email} qua máy chủ SMTP."}
        except Exception as exc:
            return {"sent": False, "provider": "smtp", "note": f"Không gửi được qua SMTP ({exc}). Vui lòng sao chép liên kết thủ công."}

    if settings.resend_api_key:
        try:
            resp = httpx.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {settings.resend_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": "TalentFlow AI <onboarding@resend.dev>",
                    "to": [to_email],
                    "subject": subject,
                    "html": html_body,
                },
                timeout=10.0,
            )
            if resp.status_code in (200, 201):
                return {"sent": True, "provider": "resend", "note": f"Đã gửi email tới {to_email} qua Resend."}
            return {
                "sent": False,
                "provider": "resend",
                "note": f"Resend giới hạn domain ({resp.status_code}). Hãy cấu hình Gmail SMTP trong .env hoặc sao chép liên kết.",
            }
        except Exception as exc:
            return {"sent": False, "provider": "resend", "note": f"Lỗi kết nối dịch vụ email ({exc})."}

    return {
        "sent": False,
        "provider": "none",
        "note": "Chưa cấu hình tài khoản SMTP trong backend/.env. Bạn có thể sao chép liên kết bên dưới để gửi cho ứng viên.",
    }


def send_magic_link_email(to_email: str, magic_link: str, department_name: str = "", position_title: str = "") -> dict[str, str | bool]:
    html = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: #0f172a; color: #ffffff; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 18px;">GTS Việt Nam — Cổng Tiếp nhận Nhân sự (TalentFlow AI)</h2>
      </div>
      <div style="padding: 24px; color: #1e293b; line-height: 1.6;">
        <p>Xin chào,</p>
        <p>Chào mừng bạn gia nhập <b>Công ty Cổ phần Giải pháp Công nghệ Toàn cầu (GTS Việt Nam)</b>{f' tại <b>{department_name}</b> ({position_title})' if department_name else ''}.</p>
        <p>Vui lòng nhấn vào liên kết bảo mật (chỉ sử dụng 01 lần, hiệu lực 24 giờ) dưới đây để tải hồ sơ và xác nhận thông tin tiếp nhận nhân sự:</p>
        <p style="margin: 24px 0;">
          <a href="{magic_link}" style="background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: bold;">
            Hoàn tất Hồ sơ Tiếp nhận Nhân sự
          </a>
        </p>
        <p style="font-size: 12px; color: #64748b;">Hoặc mở đường dẫn: <a href="{magic_link}">{magic_link}</a></p>
      </div>
    </div>
    """
    return send_system_email(to_email, "[GTS Việt Nam] Liên kết hoàn tất hồ sơ tiếp nhận nhân sự", html)


def send_welcome_account_email(to_email: str, full_name: str, employee_code: str, temp_password: str, contract_code: str) -> dict[str, str | bool]:
    html = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: #0f172a; color: #ffffff; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Thông báo Tiếp nhận Chính thức & Cấp Tài khoản Nội bộ</h2>
      </div>
      <div style="padding: 24px; color: #1e293b; line-height: 1.6;">
        <p>Xin chào <b>{full_name}</b>,</p>
        <p>Hồ sơ tiếp nhận của bạn đã được Bộ phận Nhân sự GTS Việt Nam phê duyệt:</p>
        <ul>
          <li><b>Mã nhân viên:</b> {employee_code}</li>
          <li><b>Hợp đồng thử việc:</b> {contract_code}</li>
          <li><b>Tài khoản đăng nhập:</b> {to_email}</li>
          <li><b>Mật khẩu khởi tạo:</b> <code>{temp_password}</code></li>
        </ul>
        <p>Vui lòng đăng nhập tại <a href="{settings.frontend_url}">{settings.frontend_url}</a> để ký xác nhận điện tử Hợp đồng thử việc và đổi mật khẩu cá nhân.</p>
      </div>
    </div>
    """
    return send_system_email(to_email, f"[GTS Việt Nam] Cấp tài khoản nội bộ & Hợp đồng {contract_code}", html)
