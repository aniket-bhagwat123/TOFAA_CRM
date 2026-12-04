"""Sending email: Microsoft Graph when it is set up, otherwise Resend."""
import logging
import time
from concurrent.futures import ThreadPoolExecutor

from src.core import graph_mail
from src.core.config import settings
from src.core.email_layout import render
from src.core.errors import AppError

log = logging.getLogger(__name__)
_outbox = ThreadPoolExecutor(max_workers=1, thread_name_prefix="email")  # one at a time: providers limit the rate


def notifications_on() -> bool:
    return settings.EMAIL_NOTIFICATIONS_ENABLED and email_enabled()


def send_later(to: str | None, subject: str, *, link: str = "/", button: str = "Open TOFAA CRM", **content) -> None:
    """An automatic email, sent in the background. A failure is logged and never fails the action behind it.
    `content` is what email_layout.render takes (eyebrow, heading, reason, name, intro, details, sections, note)."""
    if not to or not notifications_on():
        return
    html = render(button=(button, settings.FRONTEND_URL.rstrip("/") + link), **content)
    _outbox.submit(_deliver, to, " ".join(subject.split()), html)


def _deliver(to: str, subject: str, html: str) -> None:
    # shortcut: no retry or stored queue, add one if lost emails become a problem
    try:
        send_email(to, subject, html)
    except Exception:  # noqa: BLE001
        log.warning("notification email failed: %s", subject, exc_info=True)
    time.sleep(graph_mail.PAUSE_SECONDS if graph_mail.configured() else 0.6)


def email_enabled() -> bool:
    return graph_mail.configured() or bool(settings.RESEND_API_KEY and settings.RESEND_FROM_EMAIL)


def send_email(to: str, subject: str, html: str, attachments: list[tuple[str, bytes]] | None = None) -> None:
    if not email_enabled():
        raise AppError("Email is not set up yet. Add the MS_ mail settings on the server, or send by WhatsApp.", status_code=503)
    if graph_mail.configured():
        try:
            graph_mail.send(to, subject, html, attachments)
        except graph_mail.MailError as exc:
            log.error("email send failed: %s", exc)
            raise AppError("The email could not be sent. Check the address and try again.", status_code=502) from exc
        return
    import resend

    resend.api_key = settings.RESEND_API_KEY
    params = {
        "from": settings.RESEND_FROM_EMAIL, "to": [to], "subject": subject, "html": html,
        "attachments": [{"filename": name, "content": list(content)} for name, content in (attachments or [])],
    }
    try:
        resend.Emails.send(params)
    except Exception as exc:  # noqa: BLE001
        log.exception("email send failed")
        raise AppError("The email could not be sent. Check the address and try again.", status_code=502) from exc
