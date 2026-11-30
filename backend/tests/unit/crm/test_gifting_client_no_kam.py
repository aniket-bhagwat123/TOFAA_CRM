"""A client arriving from Gifting OS has no KAM until a sales manager or admin chooses one."""
from src.modules.integrations import gifting_people


class _Query:
    def __init__(self, written):
        self.written = written

    def insert(self, row):
        self.written.append(row)
        return self

    def __getattr__(self, name):
        return lambda *a, **k: self

    def execute(self):
        return type("R", (), {"data": [{"id": "company-1"}]})()


def test_a_new_gifting_os_client_gets_no_kam(monkeypatch):
    written: list[dict] = []
    db = type("Db", (), {"table": lambda self, name: _Query(written)})()
    nobody = type("Q", (), {"limit": lambda self, n: self, "execute": lambda self: type("R", (), {"data": []})()})
    monkeypatch.setattr(gifting_people, "get_service_client", lambda: db)
    monkeypatch.setattr(gifting_people, "linked_company", lambda tenant: None)
    monkeypatch.setattr(gifting_people, "live", lambda q, table: nobody())
    gifting_people.link_account("tenant-1", "New Client")
    [row] = written
    assert row["gifting_tenant_id"] == "tenant-1" and not row.get("account_owner_id")
