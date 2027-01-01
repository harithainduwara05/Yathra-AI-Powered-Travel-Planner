"""Sends email through any SMTP service (Gmail with an app password, Brevo, ...), set in backend/.env."""

import html
import logging
import smtplib
import ssl
from concurrent.futures import ThreadPoolExecutor
from email.message import EmailMessage

from .config import get_settings

log = logging.getLogger("uvicorn.error")
_outbox = ThreadPoolExecutor(2, thread_name_prefix="mail")  # notices, which nobody waits for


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
    "close": ("Enter this code to delete your YATHRA account:",
              "Your account stays as it is without the code. Never give it to anyone."),
    "reopen": ("Enter this code to keep your YATHRA account:", "Never give this code to anyone."),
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


def send_notice(to: str, subject: str, hello: str, text: str, facts: list[tuple[str, str]], quote: tuple[str, str],
                button: tuple[str, str]) -> None:
    """Emails news in the background. Problems are only logged. Does nothing without SMTP settings.

    `quote` is (label, words someone else wrote); left out when there are none.
    """
    s = get_settings()
    if not s.smtp_host:
        return
    msg = EmailMessage()
    msg["Subject"] = " ".join(subject.split())  # a line break is not allowed here
    msg["From"] = s.smtp_from or s.smtp_user
    msg["To"] = to
    said = f"{quote[0]}:\n{quote[1]}\n\n" if quote[1] else ""
    lines = "\n".join(f"{k}: {v}" for k, v in facts)
    msg.set_content(f"{hello}\n\n{text}\n\n{lines}\n\n{said}{button[0]}: {button[1]}\n")
    e = html.escape
    rows = "".join(f'<tr><td style="padding:4px 16px 4px 0;color:#5b7377">{e(k)}</td><td style="padding:4px 0"><b>{e(v)}</b></td></tr>'
                   for k, v in facts)
    said = (f'<p style="background:#ecfdf5;border-radius:12px;padding:12px 16px;white-space:pre-line"><b>{e(quote[0])}:</b> {e(quote[1])}</p>'
            if quote[1] else "")
    msg.add_alternative(f"""\
<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0c2a2f">
  <p style="font-size:20px;font-weight:bold;color:#047857;margin:0 0 16px">YATHRA</p>
  <p>{e(hello)}</p>
  <p>{e(text)}</p>
  <table style="border-collapse:collapse;font-size:15px">{rows}</table>
  {said}
  <p style="margin:24px 0"><a href="{e(button[1])}" style="background:#047857;color:#ffffff;text-decoration:none;font-weight:bold;border-radius:999px;padding:12px 24px">{e(button[0])}</a></p>
</div>
""", subtype="html")
    _outbox.submit(_send_quietly, msg)


def _send_quietly(msg: EmailMessage) -> None:
    try:
        _send(msg)
    except MailError:
        pass  # _send wrote it to the log
    except Exception:  # noqa: BLE001 - nobody is waiting for this thread to report it
        log.exception("Could not send a notice")
