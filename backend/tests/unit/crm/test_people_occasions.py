"""Importing the same person again adds the new occasion instead of rejecting them."""
import pytest

from src.core.errors import ConflictError
from src.modules.people import io


def test_occasions_are_added_once():
    assert io.add_occasions("Diwali", "Eid") == "Diwali, Eid"
    assert io.add_occasions("Diwali, Eid", "eid") is None
    assert io.add_occasions(None, "Diwali, Eid") == "Diwali, Eid"


def test_a_saved_person_and_a_repeated_row_both_gain_occasions(monkeypatch):
    person = {"id": "p1", "version": 1, "gifting_occasion": "Diwali"}
    updates, events = [], []
    monkeypatch.setattr(io.service, "client_account", lambda *a: None)

    def create(user, body, source):
        raise ConflictError("dup", data={"duplicates": [{"id": "p1", "name": "Asha", "reasons": ["SAME_MOBILE"]}]})

    def update(user, recipient_id, body):
        updates.append(body.gifting_occasion)
        person.update(gifting_occasion=body.gifting_occasion, version=person["version"] + 1)

    monkeypatch.setattr(io.service, "create", create)
    monkeypatch.setattr(io.service, "person_row", lambda user, i: dict(person))
    monkeypatch.setattr(io.service, "update", update)
    monkeypatch.setattr(io.os_modules, "read", lambda *a: {"items": []})
    monkeypatch.setattr(io.os_modules, "write", lambda user, c, m, what, payload: events.append(payload["event"]["eventName"]))
    file = (b"Name,Mobile Number,Gifting Occasion,Occasion Date\n"
            b"Asha,9876543210,Eid,\n"
            b"Asha,9876543210,New Year,01/01/2027\n"
            b"Asha,9876543210,New Year,01/01/2027\n")
    result = io.import_file(None, "c", "p.csv", file)
    assert updates == ["Diwali, Eid", "Diwali, Eid, New Year"] and events == ["New Year"]
    assert (result["created"], result["occasions"], result["events"], len(result["skipped"])) == (0, 2, 1, 1)


@pytest.mark.parametrize("name, day, exists", [
    ("diwali", None, True), ("Eid", None, False), ("Holi", None, True), ("Holi", "2027-03-22", True), ("Holi", "2028-03-11", False),
    ("Diwali", "2027-10-29", False), ("Birthday", "2027-02-14", True), ("Birthday", None, True), ("Anniversary", "2027-02-14", False),
])
def test_what_counts_as_the_same_occasion(name, day, exists):
    person = {"id": "p1", "gifting_occasion": "Diwali", "date_of_birth": "1990-02-14"}
    events = {("p1", "holi", "2027-03-22"), ("p2", "eid", "2027-03-10")}
    assert io.has_occasion(person, events, name, day) is exists


def test_importing_an_occasion_the_person_has_is_reported(monkeypatch):
    monkeypatch.setattr(io.service, "client_account", lambda *a: None)

    def create(user, body, source):
        raise ConflictError("dup", data={"duplicates": [{"id": "p1", "name": "Asha", "reasons": ["SAME_MOBILE"]}]})

    monkeypatch.setattr(io.service, "create", create)
    monkeypatch.setattr(io.service, "person_row", lambda user, i: {"id": i, "name": "Asha", "gifting_occasion": "Eid"})
    monkeypatch.setattr(io.service, "update", lambda *a: pytest.fail("nothing is changed"))
    monkeypatch.setattr(io.os_modules, "read", lambda *a: {"items": []})
    result = io.import_file(None, "c", "p.csv", b"Name,Mobile Number,Gifting Occasion\nAsha,9876543210,Eid\n")
    assert result["occasions"] == 0 and result["skipped"][0]["reason"] == "The occasion 'Eid' already exists for Asha."

