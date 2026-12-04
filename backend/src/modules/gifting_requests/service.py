"""Gift requests of the KAM's clients, read from and handled in TOFAA Gifting OS (where they live). KAM and admin.

Which clients someone may see is decided here, with the same rule as People: an admin sees every linked client
account, a KAM only the accounts they own. Only those Gifting OS client ids are ever sent to Gifting OS.
"""
import base64
import logging
import threading
from datetime import date, datetime, timedelta, timezone
from typing import Any

import httpx

from src.core.config import settings
from src.core.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from src.core.images import sniff
from src.core.money import format_inr
from src.core.soft_delete import live
from src.core.supabase import get_service_client
from src.modules.auth.schemas import Profile, Role
from src.modules.gifting_requests import oms
from src.modules.people.service import company_scope

log = logging.getLogger(__name__)
PATH = "/api/v1/integrations/crm/gift-requests"
PLANNING = "/api/v1/integrations/crm/planning"
TIMEOUT_SECONDS = 20
NOT_CONNECTED = "The Gifting OS connection is not set up (GIFTING_OS_API_URL / GIFTING_OS_API_KEY)."
UNREACHABLE = "Gifting OS could not be reached. Try again in a moment."
OUTDATED = "The connected Gifting OS does not have this feature yet. Deploy the latest Gifting OS and try again."
PASS_THROUGH = {403, 404, 409, 422}  # Gifting OS refusals the person should read as they are
ALERT_DAYS = 3  # only requests submitted this recently raise an alert
PHOTO_MAX_BYTES = 5 * 1024 * 1024
DELIVERY_ROLES = (Role.ADMIN, Role.KAM)  # who may change delivery details from the CRM; a KAM only for their own accounts
DELIVERY_STATUSES = {"SUBMITTED", "IN_REVIEW", "NEEDS_INFO", "PROPOSAL_READY"}  # not once confirmed


def may_act(user: Profile) -> bool:
    """During a pilot only the listed people may change anything."""
    pilot = {e.strip().lower() for e in settings.GIFTING_PILOT_EMAILS.split(",") if e.strip()}
    return not pilot or (getattr(user, "email", None) or "").lower() in pilot


def require_may_act(user: Profile) -> None:
    if not may_act(user):
        raise ForbiddenError("Changes from the CRM are in a pilot, and your account is not part of it yet.")


def accounts(user: Profile) -> dict[str, dict[str, str]]:
    """Gifting OS client id -> CRM account, for the linked accounts this person may see."""
    scope = company_scope(user)  # refuses every role except KAM and admin
    if scope is not None and not scope:
        return {}
    q = get_service_client().table("companies").select("id,name,gifting_tenant_id").not_.is_("gifting_tenant_id", "null")
    q = live(q, "companies")
    if scope is not None:
        q = q.in_("id", scope)
    return {str(c["gifting_tenant_id"]): {"id": c["id"], "name": c["name"]} for c in q.order("name").limit(300).execute().data}


def _call(path: str, body: dict[str, Any], base: str = PATH) -> dict[str, Any]:
    if not settings.GIFTING_OS_API_URL or len(settings.GIFTING_OS_API_KEY) < 32:
        raise AppError(NOT_CONNECTED, status_code=503)
    try:
        res = httpx.post(settings.GIFTING_OS_API_URL.rstrip("/") + base + path, json=body,
                         headers={"X-API-Key": settings.GIFTING_OS_API_KEY}, timeout=TIMEOUT_SECONDS, follow_redirects=False)
        if res.status_code == 404 and _no_such_address(res):  # an older Gifting OS, not a missing request
            raise AppError(OUTDATED, status_code=502)
        if res.status_code == 404 and base == PATH and path != "/search":
            raise NotFoundError("Gift request not found.")
        if res.status_code in PASS_THROUGH:
            raise AppError(str(res.json().get("message") or UNREACHABLE), status_code=res.status_code)
        res.raise_for_status()
        return res.json()["data"]
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        log.warning("Gifting OS gift request call failed: %s", type(exc).__name__)
        raise AppError(UNREACHABLE, status_code=502) from exc


def _no_such_address(res: httpx.Response) -> bool:
    """The framework's own 404 says just "Not Found"; a missing record names what is missing."""
    try:
        body = res.json()
        return (body.get("message") or body.get("detail")) == "Not Found"
    except (ValueError, AttributeError):
        return False


def _named(item: dict, linked: dict) -> dict:
    account = linked.get(str(item.get("tenantId"))) or {}
    return {**item, "accountId": account.get("id"), "accountName": account.get("name")}


def search(user: Profile, *, company_id: str | None, status: str | None, search: str | None, page: int, limit: int, group_id: str | None = None,
           recipient_id: str | None = None, date_from: date | None = None, date_to: date | None = None) -> dict:
    linked = accounts(user)
    choices = [a for a in linked.values()]
    wanted = [t for t, a in linked.items() if not company_id or a["id"] == company_id]
    if company_id and not wanted:
        raise NotFoundError("Client not found.")
    if not wanted:
        return {"items": [], "total": 0, "page": page, "limit": limit, "counts": [], "groups": [], "recipients": [], "accounts": choices}
    body = {"tenantIds": wanted, "status": status, "search": search, "page": page, "limit": limit}
    # Filters are sent only when chosen, so a Gifting OS without them still answers.
    chosen = {"groupId": group_id, "recipientId": recipient_id,
              "dateFrom": date_from and date_from.isoformat(), "dateTo": date_to and date_to.isoformat()}
    body.update({key: value for key, value in chosen.items() if value})
    data = _call("/search", body)
    groups = [_named(g, linked) for g in data.get("groups") or []]
    out = {**data, "items": [_named(i, linked) for i in data["items"]], "groups": groups, "accounts": choices}
    if "recipients" in data:  # absent from an older Gifting OS: the screen then hides the filters it cannot answer
        out["recipients"] = [_named(r, linked) for r in data["recipients"]]
    return out


def _shaped(user: Profile, data: dict, linked: dict) -> dict:
    """A request as the CRM shows it: its account, this person's allowed steps, and the OMS step when OMS is set up."""
    out = {**data, "request": _named(data["request"], linked), "omsEnabled": oms.configured()}
    out["canEditDelivery"] = bool(
        may_act(user) and data.get("actionsEnabled") and getattr(user, "role", None) in DELIVERY_ROLES
        and data["request"].get("status") in DELIVERY_STATUSES
    )
    if not may_act(user):
        out.update(actionsEnabled=False, allowedActions=[], pilotOnly=True)
    elif oms.configured():
        out["allowedActions"] = ["send_to_oms" if a == "start_fulfilment" else a for a in data.get("allowedActions", [])]
    return out


def detail(user: Profile, request_id: str) -> dict:
    linked = accounts(user)
    if not linked:
        raise NotFoundError("Gift request not found.")
    return _shaped(user, _call(f"/{request_id}", {"tenantIds": list(linked)}), linked)


def act(user: Profile, request_id: str, action: str, note: str | None, proposal: dict | None) -> dict:
    require_may_act(user)
    linked = accounts(user)
    if not linked:
        raise NotFoundError("Gift request not found.")
    if action == "send_to_oms":
        if not oms.configured():
            raise ConflictError("OMS is not connected yet.")
        current = _call(f"/{request_id}", {"tenantIds": list(linked)})
        if "start_fulfilment" not in current.get("allowedActions", []):  # not confirmed, or changes are switched off
            raise ConflictError("Only a confirmed request can be sent to OMS.")
        reference = oms.send(_named(current["request"], linked), sent_by=user.full_name or "TOFAA team")
        # If the update below fails the person can send again: OMS knows the request and makes no second order.
        action, note = "start_fulfilment", f"Sent to OMS (reference {reference})"
    elif action == "start_fulfilment" and oms.configured():
        raise ConflictError("Send this request to OMS instead.")
    data = _call(f"/{request_id}/actions", {
        "tenantIds": list(linked), "action": action, "note": note, "proposal": proposal,
        "actorId": user.id, "actorName": (user.full_name or "TOFAA team")[:100],
    })
    return _shaped(user, data, linked)


def proposal_image(user: Profile, request_id: str, data: bytes) -> dict:
    """Save a photo for a proposal option in Gifting OS and return its address."""
    require_may_act(user)
    linked = accounts(user)
    if not linked:
        raise NotFoundError("Gift request not found.")
    if len(data) > PHOTO_MAX_BYTES:
        raise AppError("The photo must be 5 MB or smaller.", status_code=413)
    kind = sniff(data)
    if not kind:
        raise AppError("Use a PNG, JPEG or WebP picture.", status_code=422)
    return _call(f"/{request_id}/proposal-image", {
        "tenantIds": list(linked), "content": base64.b64encode(data).decode(), "contentType": kind[0],
    })


def change_delivery(user: Profile, request_id: str, delivery_date: date | None, delivery_address: str | None, reason: str | None) -> dict:
    require_may_act(user)
    if user.role not in DELIVERY_ROLES:
        raise ForbiddenError("Only the account's KAM or an admin can change delivery details.")
    linked = accounts(user)
    if not linked:
        raise NotFoundError("Gift request not found.")
    data = _call(f"/{request_id}/delivery", {
        "tenantIds": list(linked), "actorId": user.id, "actorName": (user.full_name or "TOFAA team")[:100],
        "deliveryDate": delivery_date and delivery_date.isoformat(), "deliveryAddress": delivery_address, "reason": reason,
    })
    return _shaped(user, data, linked)


def raise_delivery_alerts(user: Profile) -> None:
    """A bell alert when a client changes the delivery date or address (once per change)."""
    from src.modules.notifications.service import notify  # that module calls this one

    linked = accounts(user)
    if not linked:
        return
    for change in _call("/delivery-changes", {"tenantIds": list(linked)}):
        account = (linked.get(str(change["tenantId"])) or {}).get("name") or "A client"
        notify(user.id, f"giftdelivery:{change['eventId']}", "Delivery details changed",
               f"{account}: {change['title']}", f"/gifting-requests?open={change['requestId']}", {
                   "intro": [f"{account} changed where or when a gift should be delivered.", *(change.get("note") or "").splitlines()],
                   "details": [("Client", account), ("Request ID", change.get("requestCode")), ("Request", change["title"])],
               })


def raise_alerts(user: Profile) -> int:
    """A bell alert for each recently submitted request of this KAM's clients (once per request and submission)."""
    from src.modules.notifications.service import notify  # that module calls this one

    found = search(user, company_id=None, status="SUBMITTED", search=None, page=1, limit=50)
    since = datetime.now(timezone.utc) - timedelta(days=ALERT_DAYS)
    raised = 0
    for r in found["items"]:
        sent = r.get("submittedAt") or r["updatedAt"]  # a delivery change moves updatedAt, which must not alert again
        at = datetime.fromisoformat(str(sent).replace("Z", "+00:00"))
        if at < since:
            continue
        due, budget = r.get("deliveryDate"), r.get("requestedBudget")
        notify(user.id, f"giftreq:{r['id']}:{sent}", "New gift request",
               f"{r.get('accountName') or 'A client'}: {r['title']}", f"/gifting-requests?open={r['id']}", {
                   "intro": ["Your client has sent a new gift request that is waiting for review."],
                   "details": [("Client", r.get("accountName")), ("Request ID", r.get("requestCode")), ("Request", r["title"]),
                               ("Gift for", r.get("recipientName")), ("Occasion", r.get("occasionName") or r.get("eventName")),
                               ("Deliver by", f"{date.fromisoformat(due[:10]):%d %b %Y}" if due else None),
                               ("Budget", format_inr(budget) if budget else None)],
               })
        raised += 1
    return raised


def raise_alerts_in_background(user: Profile) -> None:
    """The notification poll never waits for Gifting OS, and works when it is down."""
    if user.role != Role.KAM or not settings.GIFTING_OS_API_URL:
        return

    def run() -> None:
        for check in (raise_alerts, raise_delivery_alerts):
            try:
                check(user)
            except Exception as exc:  # noqa: BLE001 - the next poll tries again
                log.warning("gift request alerts failed: %s", type(exc).__name__)

    threading.Thread(target=run, name="gift-request-alerts", daemon=True).start()


# --- occasions, events and new requests -------------------------------------------------------------------------------

def _client(user: Profile, company_id: str) -> dict[str, Any]:
    """The Gifting OS client behind this CRM account, if the person may work on it."""
    linked = accounts(user)
    tenant = next((t for t, a in linked.items() if a["id"] == company_id), None)
    if not tenant:
        raise NotFoundError("Client not found, or it is not linked to Gifting OS.")
    return {"tenantIds": [tenant], "tenantId": tenant}


def _writer(user: Profile, company_id: str) -> dict[str, Any]:
    require_may_act(user)
    return {**_client(user, company_id), "actorId": user.id, "actorName": (user.full_name or "TOFAA team")[:100]}


def planning_accounts(user: Profile) -> list[dict[str, str]]:
    return list(accounts(user).values())


def options(user: Profile, company_id: str, recipient_id: str | None) -> dict:
    data = _call("/options", {**_client(user, company_id), "recipientId": recipient_id}, PLANNING)
    return data if may_act(user) else {**data, "actionsEnabled": False}


def create_occasion(user: Profile, company_id: str, occasion: dict) -> dict:
    return _call("/occasions", {**_writer(user, company_id), "occasion": occasion}, PLANNING)


def create_event(user: Profile, company_id: str, recipient_id: str, event: dict) -> dict:
    return _call("/events", {**_writer(user, company_id), "recipientId": recipient_id, "event": event}, PLANNING)


def create_request(user: Profile, company_id: str, request: dict) -> dict:
    # _writer refuses a client the person may not work on, so a KAM only raises requests for their own.
    return _call("/gift-requests", {**_writer(user, company_id), "request": request}, PLANNING)


def apply_oms_status(request_id: str, status: str, reference: str | None) -> dict:
    """A signed status update from OMS. Repeats are harmless; a missed "dispatched" is filled in before "delivered"."""
    q = get_service_client().table("companies").select("gifting_tenant_id").not_.is_("gifting_tenant_id", "null")
    scope = {"tenantIds": [str(r["gifting_tenant_id"]) for r in q.limit(300).execute().data]}
    current = _call(f"/{request_id}", scope)["request"]["status"]
    steps = oms.STEPS[status].get(current)
    if steps is None:
        raise ConflictError(f"The request is {current}, so it cannot be marked {status}.")
    note = f"From OMS (reference {reference})" if reference else "From OMS"
    for action in steps:
        _call(f"/{request_id}/actions", {**scope, "action": action, "note": note, "proposal": None,
                                         "actorId": oms.SYSTEM_ACTOR, "actorName": "OMS"})
    return {"requestId": request_id, "status": status if steps else current, "changed": bool(steps)}
