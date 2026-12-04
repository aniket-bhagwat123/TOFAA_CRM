"""Microsoft Graph mail: what is sent, and how refusals come back. No real network calls."""
import pytest

from src.core import graph_mail
from src.core.config import settings


class _Res:
    def __init__(self, status, body=None, headers=None):
        self.status_code, self._body, self.headers = status, body or {}, headers or {}

    def json(self):
        return self._body


@pytest.fixture
def calls(monkeypatch):
    for name in ("MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_SENDER_EMAIL"):
        monkeypatch.setattr(settings, name, f"{name.lower()}@x")
    monkeypatch.setattr(graph_mail, "_token", ("", "", 0.0))
    made, answers = [], [_Res(202)]

    def post(url, **kw):
        made.append((url, kw))
        if "login.microsoftonline.com" in url:
            return _Res(200, {"access_token": "t", "expires_in": 3600})
        return answers.pop(0) if answers else _Res(202)

    monkeypatch.setattr(graph_mail.httpx, "post", post)
    return made, answers


def test_a_message_is_sent_from_the_company_mailbox_and_the_token_is_reused(calls):
    made, _ = calls
    graph_mail.send("a@b.com", "Hi", "<p>x</p>", [("q.pdf", b"data")])
    graph_mail.send("a@b.com", "Hi", "<p>x</p>")
    assert [url.rsplit("/", 1)[-1] for url, _ in made] == ["token", "sendMail", "sendMail"]
    message = made[1][1]["json"]["message"]
    assert "/users/ms_sender_email@x/sendMail" in made[1][0]
    assert message["toRecipients"] == [{"emailAddress": {"address": "a@b.com"}}]
    assert message["attachments"][0]["contentBytes"] == "ZGF0YQ=="


def test_a_refusal_is_reported(calls):
    _, answers = calls
    answers[:] = [_Res(403, {"error": {"code": "ErrorAccessDenied"}})]
    with pytest.raises(graph_mail.MailError, match="403 ErrorAccessDenied"):
        graph_mail.send("a@b.com", "Hi", "x")


def test_attachments_that_are_too_large_are_refused_before_anything_is_sent(calls):
    made, _ = calls
    with pytest.raises(graph_mail.MailError):
        graph_mail.send("a@b.com", "Hi", "x", [("big", b"0" * (graph_mail.MAX_ATTACHMENT_BYTES + 1))])
    assert not made


def test_without_all_four_settings_graph_is_off(calls, monkeypatch):
    assert graph_mail.configured()
    monkeypatch.setattr(settings, "MS_CLIENT_SECRET", "")
    assert not graph_mail.configured()
