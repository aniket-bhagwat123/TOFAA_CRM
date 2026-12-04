"""Sending mail through Microsoft Graph, as the company mailbox (app registration "TOFAA Mailer", Mail.Send).

Used when all four MS_ settings are filled in; without them the app keeps sending through Resend.
The same file lives in TOFAA CRM and Gifting OS.
"""
import base64
import logging
import threading
import time

import httpx

from src.core.config import settings

log = logging.getLogger(__name__)
TIMEOUT_SECONDS = 20
MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024  # larger files need Graph's upload session and the Mail.ReadWrite permission
MAX_WAIT_SECONDS = 10  # how long to wait when Microsoft asks us to slow down
PAUSE_SECONDS = 2.1  # between background emails: Microsoft 365 allows about 30 a minute from one mailbox
_token: tuple[str, str, float] = ("", "", 0.0)  # client id, token, when to fetch a new one
_lock = threading.Lock()


class MailError(Exception):
    """Microsoft did not accept the message. The text is safe to log: it never holds the secret or the token."""


def configured() -> bool:
    return all((settings.MS_TENANT_ID, settings.MS_CLIENT_ID, settings.MS_CLIENT_SECRET, settings.MS_SENDER_EMAIL))


def _access_token() -> str:
    global _token
    with _lock:
        client, token, renew_at = _token
        if client == settings.MS_CLIENT_ID and token and time.monotonic() < renew_at:
            return token
        res = httpx.post(
            f"https://login.microsoftonline.com/{settings.MS_TENANT_ID}/oauth2/v2.0/token",
            data={"client_id": settings.MS_CLIENT_ID, "client_secret": settings.MS_CLIENT_SECRET,
                  "grant_type": "client_credentials", "scope": "https://graph.microsoft.com/.default"},
            timeout=TIMEOUT_SECONDS,
        )
        if res.status_code != 200:  # most often: the secret expired
            raise MailError(f"Microsoft sign-in failed ({res.status_code} {_error_code(res)}). Check MS_CLIENT_SECRET and its expiry date.")
        data = res.json()
        _token = (settings.MS_CLIENT_ID, data["access_token"], time.monotonic() + int(data.get("expires_in", 3600)) - 120)
        return _token[1]


def _error_code(res: httpx.Response) -> str:
    try:
        error = res.json().get("error")
        return str(error.get("code") if isinstance(error, dict) else error)
    except (ValueError, AttributeError):
        return ""


def send(to: str, subject: str, html: str, attachments: list[tuple[str, bytes]] | None = None) -> None:
    """Send one email. Microsoft's 202 means accepted for sending, not delivered."""
    files = attachments or []
    if sum(len(content) for _, content in files) > MAX_ATTACHMENT_BYTES:
        raise MailError("The attachments are larger than 3 MB.")
    message = {
        "subject": subject, "body": {"contentType": "HTML", "content": html},
        "toRecipients": [{"emailAddress": {"address": to}}],
        "attachments": [{"@odata.type": "#microsoft.graph.fileAttachment", "name": name,
                         "contentBytes": base64.b64encode(content).decode()} for name, content in files],
    }
    url = f"https://graph.microsoft.com/v1.0/users/{settings.MS_SENDER_EMAIL}/sendMail"
    try:
        for attempt in (1, 2):
            res = httpx.post(url, json={"message": message, "saveToSentItems": True},
                             headers={"Authorization": f"Bearer {_access_token()}"}, timeout=TIMEOUT_SECONDS)
            if res.status_code == 202:
                return
            wait = res.headers.get("Retry-After", "")
            if res.status_code != 429 or attempt == 2 or not wait.isdigit() or int(wait) > MAX_WAIT_SECONDS:
                break
            time.sleep(int(wait))
    except httpx.HTTPError as exc:
        raise MailError(f"Microsoft could not be reached ({type(exc).__name__}).") from exc
    raise MailError(f"Microsoft refused the email ({res.status_code} {_error_code(res)}).")
