"""Alerts that must go out even when nobody has the CRM open, so their emails are sent.

Runs only when automatic emails are on. Every alert is saved once per person (dedupe key), so restarts and several
servers do not send it twice.
shortcut: a thread inside the API, so nothing runs while the server sleeps; move to a cron job if that matters.
"""
import logging
import threading
import time
from datetime import date, datetime, timedelta

from src.core import email
from src.core.dates import now_ist
from src.core.soft_delete import live
from src.core.supabase import get_service_client
from src.modules.auth.schemas import KAM_VALUES, Role
from src.modules.auth.service import get_profile
from src.modules.clients.service import calendar_dates
from src.modules.gifting_requests import service as gifting_requests
from src.modules.notifications import service as notifications
from src.modules.people import rules

log = logging.getLogger(__name__)
EVERY_SECONDS = 15 * 60
DAYS_AHEAD = 7
MAX_LINES = 40
PAGE = 1000


def _people(company_ids: list[str]) -> list[dict]:
    out: list[dict] = []
    while True:
        rows = (get_service_client().table("recipients").select("name,company_id,date_of_birth,anniversary_date")
                .in_("company_id", company_ids).eq("status", "ACTIVE").is_("deleted_at", "null")
                .order("id").range(len(out), len(out) + PAGE - 1).execute().data)
        out += rows
        if len(rows) < PAGE:
            return out


def occasion_lines(companies: dict[str, str], people: list[dict], festivals: list[str], on: date, today: date) -> list[str]:
    """What falls on `on`: festivals, then the birthdays and anniversaries of the KAM's clients' people."""
    lines = [f"Festival: {name}" for name in festivals]
    for p in people:
        for label, key in (("Birthday", "date_of_birth"), ("Anniversary", "anniversary_date")):
            if rules.next_date(p.get(key), today) == on:
                lines.append(f"{label}: {p['name']} ({companies.get(p['company_id'], 'client')})")
    return lines


def _occasions(user_id: str, today: date) -> None:
    db = get_service_client()
    on = today + timedelta(days=DAYS_AHEAD)
    key = f"occasions:{on.isoformat()}"
    if db.table("notifications").select("user_id").eq("user_id", user_id).eq("dedupe_key", key).limit(1).execute().data:
        return
    q = db.table("companies").select("id,name").eq("account_owner_id", user_id).not_.is_("client_since", "null")
    companies = {c["id"]: c["name"] for c in live(q, "companies").limit(500).execute().data}
    if not companies:
        return
    festivals = sorted(name.title() for name, dates in calendar_dates().items() if on in dates)
    lines = occasion_lines(companies, _people(list(companies)), festivals, on, today)
    if not lines:
        return
    if len(lines) > MAX_LINES:
        lines = lines[:MAX_LINES] + [f"and {len(lines) - MAX_LINES} more."]
    notifications.save([{"user_id": user_id, "dedupe_key": key, "title": f"Occasions on {on:%d %b}",
                         "body": "\n".join(lines), "link": "/people", "mail": {
                             "intro": [f"These occasions for your clients are {DAYS_AHEAD} days away."],
                             "details": [("Date", f"{on:%A, %d %B %Y}"), ("Days to go", DAYS_AHEAD)],
                             "sections": [("What's coming up", [(line, None) for line in lines])],
                         }}])


def run_once(now: datetime | None = None) -> None:
    now = now or now_ist()
    rows = get_service_client().table("profiles").select("id,role").eq("is_active", True).limit(1000).execute().data
    for row in rows:
        try:
            if row["role"] in KAM_VALUES:
                if now.hour >= notifications.MORNING_HOUR:
                    _occasions(row["id"], now.date())
                gifting_requests.raise_alerts(get_profile(row["id"]))
            if row["role"] in (*KAM_VALUES, Role.SALES_MANAGER.value, Role.ADMIN.value):
                late = notifications._escalations(get_profile(row["id"]))
                if late:
                    notifications.save(late)
        except Exception:  # noqa: BLE001 - one person's failure must not stop the others
            log.warning("reminders failed for user %s", row["id"], exc_info=True)


def _loop() -> None:
    while True:
        try:
            run_once()
        except Exception:  # noqa: BLE001
            log.warning("reminder run failed", exc_info=True)
        time.sleep(EVERY_SECONDS)


def start() -> None:
    if email.notifications_on():
        threading.Thread(target=_loop, name="email-reminders", daemon=True).start()
