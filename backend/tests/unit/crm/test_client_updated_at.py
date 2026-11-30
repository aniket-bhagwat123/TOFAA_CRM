"""A client's "updated" moment, used to sort the client list."""
from src.modules.clients import service


def test_latest_history_line_wins_over_the_day_it_became_a_client():
    since, later = "2026-11-01T10:00:00+00:00", "2026-11-20T09:00:00.5+05:30"
    assert service._updated_at({"client_since": since, "activities": [{"created_at": later}]}) == later
    assert service._updated_at({"client_since": since, "activities": []}) == since
