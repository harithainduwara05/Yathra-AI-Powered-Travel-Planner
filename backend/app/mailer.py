"""Sends email through any SMTP service (Gmail with an app password, Brevo, ...), set in backend/.env."""

import logging
import smtplib
import ssl
from email.message import EmailMessage

from .config import get_settings

log = logging.getLogger("uvicorn.error")


class MailError(Exception):
    """The email service is down, or does not accept our login or message."""


class AddressRefused(MailError):
    """The email service does not accept this recipient."""


def _send(msg: EmailMessage) -> None:
    s = get_settings()
    context = ssl.create_default_context()
    try:
        if s.smtp_port == 465:
            server = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=15, context=context)
        else:
            server = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15)
        with server:
            if s.smtp_port != 465:
                server.starttls(context=context)  # never send the password or the code unencrypted
            if s.smtp_user:
                server.login(s.smtp_user, s.smtp_password)
            server.send_message(msg)
    except smtplib.SMTPRecipientsRefused as exc:
        # 5xx = no such address; 4xx = try later
        permanent = all(code >= 500 for code, _ in exc.recipients.values())
        log.warning("Email refused for the recipient (permanent: %s)", permanent)
        raise (AddressRefused if permanent else MailError)() from exc
    except (smtplib.SMTPException, OSError) as exc:
        log.error("Could not send email: %s: %s", type(exc).__name__, exc)
        raise MailError() from exc


# purpose: (what to do with the code, what it means if they did not ask for it)
TEXTS = {
    "signup": ("Enter this code on the sign-up page to create your account:", "No account is made without the code."),
    "reset": ("Enter this code to choose a new password:",
              "Your password stays the same without the code. Never give it to anyone."),
}


def send_code(to: str, code: str, minutes: int, purpose: str) -> None:
    s = get_settings()
    action, otherwise = TEXTS[purpose]
    msg = EmailMessage()
    msg["Subject"] = f"{code} is your YATHRA code"
    msg["From"] = s.smtp_from or s.smtp_user
    msg["To"] = to
    msg.set_content(
        f"{action}\n\n{code}\n\nIt works for {minutes} minutes.\n\n"
        f"If you did not ask for this, you can ignore this email. {otherwise}\n"
    )
    msg.add_alternative(f"""\
<div style="font-family:Arial,sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#0c2a2f">
  <p style="font-size:20px;font-weight:bold;color:#047857;margin:0 0 16px">YATHRA</p>
  <p>{action}</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#ecfdf5;border-radius:12px;padding:16px;text-align:center">{code}</p>
  <p>It works for {minutes} minutes.</p>
  <p style="font-size:13px;color:#5b7377">If you did not ask for this, you can ignore this email. {otherwise}</p>
</div>
""", subtype="html")
    _send(msg)
