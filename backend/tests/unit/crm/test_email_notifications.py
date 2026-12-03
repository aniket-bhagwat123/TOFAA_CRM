"""Automatic emails: off by default, sent once for new alerts only."""
from datetime import date
from types import SimpleNamespace

import pytest

from src.core import email
from src.core.config import settings
from src.modules.notifications import reminders, service


class FakeDb:
    def __init__(self, inserted):
        self.inserted = inserted

    def table(self, name):
        data = self.inserted if name == "notifications" else [{"id": "u", "email": "kam@example.com"}]
        query = SimpleNamespace(execute=lambda: SimpleNamespace(data=data))
        for method in ("upsert", "select", "in_", "eq"):
            setattr(query, method, lambda *a, **k: query)
        return query


def _row(key):
    return {"user_id": "u", "dedupe_key": key, "title": "T", "body": "B", "link": "/x"}


@pytest.fixture
def sent(monkeypatch):
    out = []
    monkeypatch.setattr(email, "send_later", lambda *a, **k: out.append((a, k)))
    monkeypatch.setattr(email, "notifications_on", lambda: True)
    return out


def test_only_new_alerts_of_the_emailed_kinds_are_sent(monkeypatch, sent):
    monkeypatch.setattr(service, "get_service_client", lambda: FakeDb([_row("giftreq:1"), _row("meeting:2")]))
    service.save([_row("giftreq:1"), _row("meeting:2")])
    (to, kwargs), = sent
    assert to == ("kam@example.com", "T") and kwargs["link"] == "/x" and kwargs["intro"] == ["B"] and kwargs["button"] == "Review request"


def test_an_alert_already_saved_is_not_emailed_again(monkeypatch, sent):
    monkeypatch.setattr(service, "get_service_client", lambda: FakeDb([]))
    service.save([_row("giftreq:1")])
    assert sent == []


def test_nothing_is_sent_while_switched_off(monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_NOTIFICATIONS_ENABLED", False)
    monkeypatch.setattr(email._outbox, "submit", lambda *a: pytest.fail("must not send"))
    email.send_later("a@example.com", "S", heading="x", eyebrow="e", reason="r")


def test_every_value_in_an_email_is_escaped():
    from src.core.email_layout import render

    html = render(eyebrow="e", heading="<h>", reason="r", name="<n>", details=[("L", "<v>"), ("Empty", None)],
                  sections=[("S", [("<i>", None)])])
    assert all(raw not in html for raw in ("<h>", "<n>", "<v>", "<i>", "Empty"))


def test_occasions_seven_days_ahead():
    people = [
        {"name": "Asha", "company_id": "c", "date_of_birth": "1990-12-10", "anniversary_date": None},
        {"name": "Ravi", "company_id": "c", "date_of_birth": "1990-12-11", "anniversary_date": "2015-12-10"},
    ]
    lines = reminders.occasion_lines({"c": "Wendy"}, people, ["Diwali"], date(2026, 12, 10), date(2026, 12, 3))
    assert lines == ["Festival: Diwali", "Birthday: Asha (Wendy)", "Anniversary: Ravi (Wendy)"]
