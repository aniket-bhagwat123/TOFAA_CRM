"""The saved connection: safe addresses, plain statuses, and a key that never leaves the server again."""
import httpx
import pytest

from src.modules.integrations import connection

KEY = "k" * 48


@pytest.fixture
def rows(monkeypatch):
    store: dict = {}
    monkeypatch.setattr(connection, "_read", lambda row: dict(store.get(row, {})))
    monkeypatch.setattr(connection, "_write", lambda row, value: store.__setitem__(row, value))
    monkeypatch.setattr(connection, "after_apply", lambda: None)
    monkeypatch.setattr(connection, "_ENV", {"key": "", "url": ""})
    monkeypatch.setattr(connection.settings, connection.KEY_ATTR, "")
    monkeypatch.setattr(connection.settings, connection.URL_ATTR, "")
    monkeypatch.setattr(connection.settings, "ENVIRONMENT", "production")  # loopback http is allowed even here
    return store


def answer(monkeypatch, status=200, data=None, error=None):
    def get(url, **kwargs):
        if error:
            raise error
        return httpx.Response(status, json={"data": data}, request=httpx.Request("GET", url))

    monkeypatch.setattr(connection.httpx, "get", get)


def configure(rows):
    rows[connection.SETTINGS_ROW] = {"apiKey": KEY, "peerUrl": "http://localhost:9000"}
    connection.apply()


@pytest.mark.parametrize("url", ["http://example.com", "ftp://localhost", "https://a.com/api/v1", "https://u:p@a.com", "nonsense"])
def test_unsafe_addresses_are_refused(rows, url):
    with pytest.raises(Exception):
        connection.clean_url(url)


def test_safe_addresses_are_tidied(rows):
    assert connection.clean_url(" https://api.example.com/ ") == "https://api.example.com"
    assert connection.clean_url("http://127.0.0.1:8001") == "http://127.0.0.1:8001"


def test_saved_values_win_and_the_environment_is_the_fallback(rows, monkeypatch):
    monkeypatch.setattr(connection, "_ENV", {"key": "e" * 40, "url": "http://localhost:1"})
    connection.apply()
    assert getattr(connection.settings, connection.KEY_ATTR) == "e" * 40
    configure(rows)
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY


def test_unreadable_storage_keeps_what_is_in_use(rows, monkeypatch):
    configure(rows)

    def broken(row):
        raise RuntimeError("no table")

    monkeypatch.setattr(connection, "_read", broken)
    assert connection.apply() is None
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY
    connection.record("error", "still does not raise")


def test_not_configured(rows):
    assert connection.check()["status"] == "not_configured"


def test_connected_both_ways(rows, monkeypatch):
    configure(rows)
    answer(monkeypatch, data={"app": connection.PEER, "back": {"code": "ok"}})
    assert connection.check()["status"] == "connected"


@pytest.mark.parametrize("kwargs,words", [
    ({"status": 401}, "refused the API key"),
    ({"status": 404}, "No connection endpoint"),
    ({"status": 500}, "returned an error"),
    ({"error": httpx.ConnectError("x")}, "could not be reached"),
    ({"error": httpx.ReadTimeout("x")}, "too long"),
    ({"data": {"app": "someone-else"}}, "That address is not"),
    ({"data": None}, "unexpected way"),
])
def test_failures_are_explained_and_logged(rows, monkeypatch, kwargs, words):
    configure(rows)
    answer(monkeypatch, **kwargs)
    result = connection.check()
    assert result["status"] == "error" and words in result["outbound"]["message"]
    assert words in rows[connection.LOG_ROW]["events"][0]["message"]


def test_one_way_connection_is_an_error(rows, monkeypatch):
    configure(rows)
    answer(monkeypatch, data={"app": connection.PEER, "back": {"code": "rejected"}})
    result = connection.check()
    assert result["status"] == "error" and result["outbound"]["ok"] and not result["inbound"]["ok"]


def test_the_key_is_never_in_what_the_screen_gets(rows, monkeypatch):
    configure(rows)
    answer(monkeypatch, status=401)
    connection.check()
    shown = connection.state()
    assert KEY not in str(shown) and shown["keyHint"] == KEY[-4:]


def test_wrong_keys_are_logged_at_most_once_a_minute(rows, monkeypatch):
    monkeypatch.setattr(connection, "_last_rejected", 0.0)
    connection.rejected()
    connection.rejected()
    assert len(rows[connection.LOG_ROW]["events"]) == 1


class Admin:
    id, email = "u1", "admin@x.test"


def generate(rows):
    reply = connection.generate_code(connection.GenerateIn(selfUrl="http://localhost:8000"), Admin())
    return reply["data"]["code"], rows[connection.SETTINGS_ROW]["pending"]["apiKey"]


def test_generating_keeps_the_working_key_until_accepted(rows):
    configure(rows)
    code, pending = generate(rows)
    assert code.startswith("tofaa1.") and getattr(connection.settings, connection.KEY_ATTR) == KEY
    assert pending not in str(connection.state()) and connection.state()["pendingUntil"]
    connection.accept(pending, "http://localhost:9100")
    assert getattr(connection.settings, connection.KEY_ATTR) == pending
    assert getattr(connection.settings, connection.URL_ATTR) == "http://localhost:9100"


def test_a_code_works_once_and_only_with_its_key(rows):
    _, pending = generate(rows)
    for wrong in (None, "x" * 64):
        with pytest.raises(Exception):
            connection.accept(wrong, "http://localhost:9100")
    connection.accept(pending, "http://localhost:9100")
    with pytest.raises(Exception):
        connection.accept(pending, "http://localhost:9100")


def test_an_expired_code_is_refused(rows):
    _, pending = generate(rows)
    rows[connection.SETTINGS_ROW]["pending"]["expiresAt"] = "2000-01-01T00:00:00+00:00"
    with pytest.raises(Exception):
        connection.accept(pending, "http://localhost:9100")


def test_a_fresh_or_idle_instance_reads_the_saved_key_before_using_it(rows, monkeypatch):
    rows[connection.SETTINGS_ROW] = {"apiKey": KEY, "peerUrl": "http://localhost:9000"}
    monkeypatch.setattr(connection, "_applied_at", float("-inf"))
    connection.refresh_if_stale()
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY
    rows[connection.SETTINGS_ROW]["apiKey"] = "n" * 48
    connection.refresh_if_stale()  # just read: not read again yet
    assert getattr(connection.settings, connection.KEY_ATTR) == KEY
    monkeypatch.setattr(connection, "_applied_at", connection._applied_at - connection.REFRESH_SECONDS)
    connection.refresh_if_stale()
    assert getattr(connection.settings, connection.KEY_ATTR) == "n" * 48
