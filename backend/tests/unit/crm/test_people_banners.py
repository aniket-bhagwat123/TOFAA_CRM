"""People (recipients + groups) and Dashboard banners: rules, validation, access and conflicts."""
from datetime import date
from io import BytesIO

import pytest
from PIL import Image
from pydantic import ValidationError

from src.core.errors import AppError, ConflictError, ForbiddenError, NotFoundError
from src.modules.auth.schemas import Profile, Role
from src.modules.banners import service as banners
from src.modules.people import io as people_io
from src.modules.people import rules, schemas
from src.modules.people import service as people

ADMIN = Profile(id="a1", role=Role.ADMIN, full_name="Admin")
KAM = Profile(id="k1", role=Role.KAM, full_name="Kam")
FINANCE = Profile(id="f1", role=Role.FINANCE, full_name="Fin")
TODAY = date(2026, 11, 25)


def png(w: int, h: int) -> bytes:
    out = BytesIO()
    Image.new("RGB", (w, h), (20, 80, 160)).save(out, "PNG")
    return out.getvalue()


# --- banners ----------------------------------------------------------------------------------------------------------

def test_banner_live_window():
    assert banners.is_live({"is_active": True}, TODAY)
    assert not banners.is_live({"is_active": False}, TODAY)
    assert not banners.is_live({"is_active": True, "starts_on": "2026-12-01"}, TODAY)
    assert not banners.is_live({"is_active": True, "ends_on": "2026-11-24"}, TODAY)
    assert banners.is_live({"is_active": True, "starts_on": "2026-11-25", "ends_on": "2026-11-25"}, TODAY)


def test_banner_audience():
    assert banners.audience_allows("ALL", Role.KAM) and banners.audience_allows("ALL", Role.ADMIN)
    assert banners.audience_allows("KAM", Role.KAM) and not banners.audience_allows("KAM", Role.ADMIN)
    assert banners.audience_allows("ADMIN", Role.ADMIN) and not banners.audience_allows("ADMIN", Role.KAM)


def test_banner_picture_is_exactly_the_cropped_size():
    assert banners.check_picture(png(2156, 198)) == ("image/png", "png")
    for wrong in ((2156, 199), (1078, 99), (1000, 90)):
        with pytest.raises(AppError, match="must be 2156 x 198"):
            banners.check_picture(png(*wrong))
    with pytest.raises(AppError, match="PNG, JPEG or WebP"):
        banners.check_picture(b"GIF89a....")
    with pytest.raises(AppError, match="Choose a banner"):
        banners.check_picture(b"")


def test_phone_and_tablet_pictures_have_their_own_exact_sizes():
    assert banners.check_picture(png(1080, 540), "mobile") == ("image/png", "png")
    assert banners.check_picture(png(1536, 512), "tablet") == ("image/png", "png")
    for screen in ("mobile", "tablet"):
        with pytest.raises(AppError, match="must be"):
            banners.check_picture(png(2156, 198), screen)


def test_deleting_a_banner_removes_all_its_pictures(monkeypatch):
    from unittest.mock import MagicMock

    removed = []
    row = {"id": "b", "image_path": "banners/w.png", "mobile_image_path": "banners/m.png", "tablet_image_path": "banners/t.png"}
    monkeypatch.setattr(banners, "_select", lambda narrow: [row])
    monkeypatch.setattr(banners, "get_service_client", MagicMock())
    monkeypatch.setattr(banners, "delete_image", lambda _bucket, path: removed.append(path))
    monkeypatch.setattr(banners, "write_audit", lambda *a: None)
    banners.delete(ADMIN, "b")
    assert removed == ["banners/w.png", "banners/m.png", "banners/t.png"]


def _stored(monkeypatch, row):
    """A banner row in a pretend database: returns the changes written and the files deleted."""
    from unittest.mock import MagicMock

    written, removed = [], []
    client = MagicMock()

    def update(changes):
        written.append(changes)
        query = MagicMock()
        query.eq.return_value.execute.return_value.data = [{**row, **changes}]
        return query

    client.return_value.table.return_value.update.side_effect = update
    monkeypatch.setattr(banners, "_select", lambda narrow: [row])
    monkeypatch.setattr(banners, "get_service_client", client)
    monkeypatch.setattr(banners, "delete_image", lambda _bucket, path: removed.append(path) if path else None)
    monkeypatch.setattr(banners, "_store", lambda data, screen="wide": "banners/new.png")
    monkeypatch.setattr(banners, "signed_urls", lambda _bucket, found: {p: p for p in found})
    monkeypatch.setattr(banners, "write_audit", lambda *a: None)
    return written, removed


def test_the_last_website_picture_cannot_be_removed(monkeypatch):
    _stored(monkeypatch, {"id": "b", "image_path": "banners/w.png"})
    with pytest.raises(AppError, match="needs a website picture"):
        banners.remove_image(ADMIN, "b", "wide", 0)


def test_pictures_are_added_after_the_others_up_to_three(monkeypatch):
    written, _ = _stored(monkeypatch, {"id": "b", "image_path": "banners/w.png", "mobile_image_path": "banners/m1.png"})
    saved = banners.set_image(ADMIN, "b", b"x", "mobile", None)
    assert written == [{"mobile_image_path": "banners/m1.png", "more_mobile_image_paths": ["banners/new.png"]}]
    assert saved["mobile_image_urls"] == ["banners/m1.png", "banners/new.png"]
    _stored(monkeypatch, {"id": "b", "image_path": "a", "more_image_paths": ["b", "c"]})
    with pytest.raises(AppError, match="at most 3"):
        banners.set_image(ADMIN, "b", b"x", "wide", None)


def test_removing_the_first_picture_moves_the_next_one_up(monkeypatch):
    written, removed = _stored(monkeypatch, {"id": "b", "image_path": "a", "more_image_paths": ["b", "c"]})
    banners.remove_image(ADMIN, "b", "wide", 0)
    assert written == [{"image_path": "b", "more_image_paths": ["c"]}]
    assert removed == ["a"]
    with pytest.raises(NotFoundError):
        banners.remove_image(ADMIN, "b", "wide", 3)


def test_a_banner_is_sent_as_one_slide_per_picture():
    row = {"id": "7", "title": "T", "sort_order": 1, "image_urls": ["w1", "w2", "w3"], "mobile_image_urls": ["m1", "m2"], "tablet_image_urls": []}
    found = banners.slides(row)
    assert [s["id"] for s in found] == ["7", "7-2", "7-3"]
    assert [(s["image_url"], s["mobile_image_url"], s["tablet_image_url"]) for s in found] == [("w1", "m1", None), ("w2", "m2", None), ("w3", "m1", None)]
    assert banners.slides({"id": "8", "image_urls": [None]}) == []


def test_banners_still_load_before_the_small_screens_migration(monkeypatch):
    from unittest.mock import MagicMock

    def narrow(query):
        result = MagicMock()
        if "mobile_image_path" in query:
            result.execute.side_effect = Exception("42703 column dashboard_banners.mobile_image_path does not exist")
        else:
            result.execute.return_value.data = [{"id": "b", "company_ids": ["c-1"]}]
        return result

    client = MagicMock()
    client.return_value.table.return_value.select.side_effect = lambda columns: columns
    monkeypatch.setattr(banners, "get_service_client", client)
    assert banners._select(narrow) == [{"id": "b", "company_ids": ["c-1"]}]


def test_banner_is_shown_to_all_or_only_to_chosen_clients():
    assert banners.shown_to({"company_ids": []}, {"c-1"}) and banners.shown_to({}, set())
    assert banners.shown_to({"company_ids": ["c-1", "c-2"]}, {"c-2"})
    assert not banners.shown_to({"company_ids": ["c-1"]}, {"c-2"})
    assert not banners.shown_to({"company_ids": ["c-1"]}, set())  # no client chosen: only the banners for everyone
    assert banners.shown_to({"company_ids": ["c-1"]}, None)  # an admin looking at all clients


def test_a_kam_manages_only_banners_for_their_own_clients(monkeypatch):
    monkeypatch.setattr(banners, "company_scope", lambda user: ["c-1", "c-2"])
    monkeypatch.setattr(banners, "_client_names", lambda ids: {i: i for i in ids})
    own = banners.own_clients(KAM)
    assert banners.can_manage({"company_ids": ["c-1"]}, own)
    assert not banners.can_manage({"company_ids": ["c-1", "c-9"]}, own)
    assert not banners.can_manage({"company_ids": []}, own)  # for every client: an admin's
    assert banners.targets(KAM, ["c-2", "c-2"]) == ["c-2"]
    with pytest.raises(AppError, match="at least one"):
        banners.targets(KAM, [])
    with pytest.raises(ForbiddenError):
        banners.targets(KAM, ["c-9"])
    assert banners.targets(ADMIN, []) == []
    monkeypatch.setattr(banners, "_select", lambda narrow: [{"id": "b", "company_ids": ["c-9"]}])
    with pytest.raises(NotFoundError):
        banners.delete(KAM, "b")


def test_banners_are_only_for_kam_and_admin():
    assert banners.live(FINANCE) == []
    with pytest.raises(ForbiddenError):
        banners.manage_list(FINANCE)


def test_banner_settings_dates_in_order():
    from src.modules.banners.router import BannerSettings
    with pytest.raises(ValidationError):
        BannerSettings(starts_on=date(2026, 12, 2), ends_on=date(2026, 12, 1))


# --- people rules -----------------------------------------------------------------------------------------------------

def test_next_occasion_is_the_sooner_and_handles_29_february():
    o = rules.next_occasion({"date_of_birth": "1990-12-10", "anniversary_date": "2015-11-30"}, TODAY)
    assert o == {"kind": "ANNIVERSARY", "label": "Anniversary", "date": "2026-11-30", "days_away": 5}
    assert rules.next_date("2000-02-29", date(2027, 1, 1)) == date(2027, 2, 28)
    assert rules.next_date("1990-11-25", TODAY) == TODAY  # today counts
    assert rules.next_occasion({}, TODAY) is None


def test_completeness_by_section():
    row = {"name": "Asha", "mobile_number": "+919876543210", "city": "Pune", "recipient_type": "INTERNAL", "date_of_birth": "1990-01-01"}
    c = rules.completeness(row, links=0, addresses=1, has_preferences=False)
    assert c["percent"] == 70 and not c["needs_attention"]  # basic 30 + occasions 20 + address 20
    bare = rules.completeness({"name": "X", "recipient_type": "EXTERNAL"}, links=0, addresses=0, has_preferences=False)
    assert bare["needs_attention"] and "company" in bare["sections"][0]["missing"]


def test_diff_lists_only_real_changes():
    assert rules.diff({"name": "A", "city": None}, {"name": "A", "city": ""}) == []
    assert rules.diff({"name": "A"}, {"name": "B"}) == [("name", "A", "B")]


# --- validation -------------------------------------------------------------------------------------------------------

def test_create_rules():
    ok = schemas.RecipientCreate(company_id="c1", name="Asha", email="  ")
    assert ok.email is None and ok.recipient_type == "INTERNAL"
    with pytest.raises(ValidationError):
        schemas.RecipientCreate(company_id="c1", name="Asha", date_of_birth=date(2999, 1, 1))
    with pytest.raises(ValidationError):
        schemas.RecipientCreate(company_id="c1", name="Asha", budget=-1)
    with pytest.raises(ValidationError):
        schemas.RecipientCreate(company_id="c1", name="Asha", surprise="x")  # unknown fields are refused


def test_update_needs_a_change_and_no_empty_required_fields():
    with pytest.raises(ValidationError):
        schemas.RecipientUpdate(version=1)
    with pytest.raises(ValidationError):
        schemas.RecipientUpdate(version=1, name=None)
    assert schemas.RecipientUpdate(version=2, city="Pune").city == "Pune"


def test_mobile_is_stored_one_way():
    assert people._mobile("98765 43210") == ("+919876543210", "9876543210")
    assert people._mobile("+44 7700 900123")[0] == "+447700900123"
    with pytest.raises(AppError):
        people._mobile("12")


def test_import_maps_headers_and_reads_dates():
    m = people_io.auto_map(["Full Name", "Phone", "DOB", "Pin Code", "Group Name"])
    assert m == {"name": "Full Name", "mobile_number": "Phone", "date_of_birth": "DOB", "postal_code": "Pin Code", "group": "Group Name"}
    assert people_io.parse_date("31/01/1990") == "1990-01-31"
    assert people_io.parse_date("1990-01-31 00:00:00") == "1990-01-31"
    with pytest.raises(ValueError):
        people_io.parse_date("next friday")
    body, group, problem = people_io.build({"Name": "Asha", "Mobile": "98765 43210", "Group": "VIP"}, {"name": "Name", "mobile_number": "Mobile", "group": "Group"}, "c1")
    assert problem is None and body.name == "Asha" and group == "VIP"
    assert people_io.build({"Name": "Asha"}, {"name": "Name", "mobile_number": "Mobile"}, "c1")[2] == "Mobile number is missing"


# --- access and conflicts ---------------------------------------------------------------------------------------------

def test_people_is_only_for_kam_and_admin():
    with pytest.raises(ForbiddenError):
        people.company_scope(FINANCE)


def test_a_kam_never_reaches_another_accounts_person(monkeypatch):
    monkeypatch.setattr(people, "company_scope", lambda u: ["mine"])
    monkeypatch.setattr(people, "_db", lambda fn: [{"id": "p1", "company_id": "someone-elses", "deleted_at": None}])
    with pytest.raises(NotFoundError):
        people.person_row(KAM, "p1")
    with pytest.raises(NotFoundError):
        people.client_account(KAM, "someone-elses")


def test_saving_an_old_copy_is_refused_with_the_latest(monkeypatch):
    monkeypatch.setattr(people, "person_row", lambda u, i, **k: {"id": "p1", "company_id": "c1", "version": 3, "name": "Asha"})
    monkeypatch.setattr(people, "_enrich", lambda rows: rows)
    with pytest.raises(ConflictError) as e:
        people.update(ADMIN, "p1", schemas.RecipientUpdate(version=2, city="Pune"))
    assert e.value.data["reason"] == "VERSION_CONFLICT" and e.value.data["current"]["version"] == 3
