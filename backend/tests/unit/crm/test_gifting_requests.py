"""Gift requests from Gifting OS: only the signed-in person's own linked accounts are ever asked for."""
from datetime import date

import pytest

from src.core.errors import AppError, ForbiddenError, NotFoundError
from src.modules.auth.schemas import Profile, Role
from src.modules.gifting_requests import service

LINKED = {"t-1": {"id": "c-1", "name": "Wendy"}}


def test_other_roles_are_refused():
    with pytest.raises(ForbiddenError):
        service.accounts(Profile.model_construct(id="u", role=Role.FINANCE))


def test_only_own_accounts_are_sent_and_names_are_added(monkeypatch):
    sent = {}

    def fake_call(path, body):
        sent.update(body)
        return {"items": [{"id": "r-1", "tenantId": "t-1"}], "total": 1, "page": 1, "limit": 25, "counts": []}

    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "_call", fake_call)
    out = service.search(None, company_id=None, status=None, search=None, page=1, limit=25)
    assert sent["tenantIds"] == ["t-1"]
    assert out["items"][0]["accountName"] == "Wendy"


def test_someone_elses_account_is_not_found_and_nothing_is_sent(monkeypatch):
    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "_call", lambda *a: pytest.fail("must not call Gifting OS"))
    with pytest.raises(NotFoundError):
        service.search(None, company_id="c-9", status=None, search=None, page=1, limit=25)


def test_a_kam_with_no_linked_account_sees_nothing(monkeypatch):
    monkeypatch.setattr(service, "accounts", lambda user: {})
    monkeypatch.setattr(service, "_call", lambda *a: pytest.fail("must not call Gifting OS"))
    assert service.search(None, company_id=None, status=None, search=None, page=1, limit=25)["items"] == []
    with pytest.raises(NotFoundError):
        service.detail(None, "r-1")


def test_an_action_carries_the_signed_in_person_and_only_their_clients(monkeypatch):
    sent = {}

    def fake_call(path, body):
        sent.update(body, path=path)
        return {"request": {"id": "r-1", "tenantId": "t-1"}, "history": []}

    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "_call", fake_call)
    service.act(Profile.model_construct(id="u-9", full_name="Asha", role=Role.KAM), "r-1", "start_review", None, None)
    assert (sent["path"], sent["tenantIds"], sent["actorId"], sent["actorName"]) == ("/r-1/actions", ["t-1"], "u-9", "Asha")


def test_only_recent_submissions_raise_an_alert(monkeypatch):
    from datetime import datetime, timezone

    from src.modules.notifications import service as notifications

    now = datetime.now(timezone.utc).isoformat()
    items = [{"id": "new", "title": "Diwali", "updatedAt": now, "accountName": "Wendy"},
             {"id": "old", "title": "Holi", "updatedAt": "2020-01-01T00:00:00+00:00"}]
    raised = []
    monkeypatch.setattr(service, "search", lambda user, **kw: {"items": items})
    monkeypatch.setattr(notifications, "notify", lambda *a: raised.append(a))
    assert service.raise_alerts(Profile.model_construct(id="u", role=Role.KAM)) == 1
    assert raised[0][4] == "/gifting-requests?open=new"


def test_new_items_are_only_made_for_the_persons_own_account(monkeypatch):
    sent = []
    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "_call", lambda path, body, base=None: sent.append((path, body)) or {})
    user = Profile.model_construct(id="u-9", full_name="Asha", role=Role.KAM)
    service.create_occasion(user, "c-1", {"occasionName": "Holi", "occasionDate": "2027-03-01"})
    assert sent[0][0] == "/occasions" and sent[0][1]["tenantId"] == "t-1" and sent[0][1]["actorId"] == "u-9"
    with pytest.raises(NotFoundError):
        service.create_request(user.model_copy(update={"role": Role.ADMIN}), "c-9", {})
    assert len(sent) == 1


@pytest.mark.parametrize("role", [Role.KAM, Role("sales_executive")])
def test_a_kam_creates_gift_requests_for_their_own_clients_only(monkeypatch, role):
    sent = []
    monkeypatch.setattr(service, "accounts", lambda user: LINKED)  # the accounts this KAM owns
    monkeypatch.setattr(service, "_call", lambda path, body, base=None: sent.append((path, body)) or {})
    user = Profile.model_construct(id="u-9", full_name="Asha", role=role)
    service.create_request(user, "c-1", {"title": "Diwali"})
    assert (sent[0][0], sent[0][1]["tenantId"], sent[0][1]["actorId"]) == ("/gift-requests", "t-1", "u-9")
    with pytest.raises(NotFoundError):
        service.create_request(user, "c-9", {})
    assert len(sent) == 1


def test_a_chosen_group_is_passed_on_and_groups_get_their_account(monkeypatch):
    sent = []

    def fake_call(path, body):
        sent.append(body)
        return {"items": [], "total": 0, "page": 1, "limit": 25, "counts": [], "groups": [{"id": "g-1", "tenantId": "t-1"}]}

    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "_call", fake_call)
    out = service.search(None, company_id=None, status=None, search=None, page=1, limit=25, group_id="g-1")
    service.search(None, company_id=None, status=None, search=None, page=1, limit=25)
    assert sent[0]["groupId"] == "g-1" and "groupId" not in sent[1]
    service.search(None, company_id=None, status=None, search=None, page=1, limit=25, recipient_id="r-1", date_from=date(2026, 12, 1))
    assert sent[2]["recipientId"] == "r-1" and sent[2]["dateFrom"] == "2026-12-01" and "dateTo" not in sent[2]
    assert out["groups"][0]["accountName"] == "Wendy"


def _detail(status="SUBMITTED"):
    return {"request": {"id": "r-1", "tenantId": "t-1", "status": status}, "history": [], "actionsEnabled": True}


@pytest.mark.parametrize("role,status,allowed", [
    (Role.KAM, "SUBMITTED", True), (Role.ADMIN, "PROPOSAL_READY", True),
    (Role.KAM, "CONFIRMED", False), (Role.ADMIN, "IN_PROGRESS", False), (Role.SALES_MANAGER, "SUBMITTED", False),
])
def test_who_is_offered_the_delivery_change(monkeypatch, role, status, allowed):
    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "_call", lambda path, body: _detail(status))
    monkeypatch.setattr(service, "may_act", lambda user: True)
    assert service.detail(Profile.model_construct(id="u", role=role), "r-1")["canEditDelivery"] is allowed


def test_a_delivery_change_carries_the_person_and_only_their_clients(monkeypatch):
    sent = {}
    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "_call", lambda path, body: sent.update(body, path=path) or _detail())
    monkeypatch.setattr(service, "may_act", lambda user: True)
    service.change_delivery(Profile.model_construct(id="u-9", full_name="Asha", role=Role.KAM), "r-1", date(2027, 1, 5), None, "Asked on call")
    assert (sent["path"], sent["tenantIds"], sent["actorId"], sent["deliveryDate"], sent["reason"]) == (
        "/r-1/delivery", ["t-1"], "u-9", "2027-01-05", "Asked on call")


def test_other_roles_cannot_change_delivery_details(monkeypatch):
    monkeypatch.setattr(service, "may_act", lambda user: True)
    monkeypatch.setattr(service, "_call", lambda *a: pytest.fail("must not call Gifting OS"))
    with pytest.raises(ForbiddenError):
        service.change_delivery(Profile.model_construct(id="u", role=Role.SALES_MANAGER), "r-1", None, "x", "y")


def test_a_delivery_change_does_not_raise_the_new_request_alert_again(monkeypatch):
    from datetime import datetime, timezone

    from src.modules.notifications import service as notifications

    now = datetime.now(timezone.utc).isoformat()
    item = {"id": "r-1", "title": "Diwali", "updatedAt": now, "submittedAt": now}
    keys = []
    monkeypatch.setattr(service, "search", lambda user, **kw: {"items": [item]})
    monkeypatch.setattr(notifications, "notify", lambda *a: keys.append(a[1]))
    user = Profile.model_construct(id="u", role=Role.KAM)
    service.raise_alerts(user)
    item["updatedAt"] = "2030-01-01T00:00:00Z"  # edited after submitting
    service.raise_alerts(user)
    assert len(set(keys)) == 1


def test_a_proposal_photo_is_checked_before_it_is_sent(monkeypatch):
    sent = {}
    monkeypatch.setattr(service, "accounts", lambda user: LINKED)
    monkeypatch.setattr(service, "may_act", lambda user: True)
    monkeypatch.setattr(service, "_call", lambda path, body: sent.update(body, path=path) or {"url": "https://x/p.png"})
    user = Profile.model_construct(id="u", role=Role.KAM)
    for data, code in ((b"not a picture", 422), (b"x" * (service.PHOTO_MAX_BYTES + 1), 413)):
        with pytest.raises(AppError) as err:
            service.proposal_image(user, "r-1", data)
        assert err.value.status_code == code and not sent
    assert service.proposal_image(user, "r-1", b"\x89PNG\r\n\x1a\n" + b"0" * 40) == {"url": "https://x/p.png"}
    assert (sent["path"], sent["tenantIds"], sent["contentType"]) == ("/r-1/proposal-image", ["t-1"], "image/png")
