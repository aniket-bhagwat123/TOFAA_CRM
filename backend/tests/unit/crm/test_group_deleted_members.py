"""Deleted people are not counted in a group, nor sent back when it is saved again."""
from src.modules.people import groups


def test_deleted_people_are_left_out_of_a_group():
    row = {"id": "g1", "members": [{"recipient_id": "a", "recipient": {"deleted_at": None}},
                                   {"recipient_id": "b", "recipient": {"deleted_at": "2026-11-01T00:00:00+00:00"}}]}
    shaped = groups._shape(row)
    assert (shaped["recipient_ids"], shaped["count"]) == (["a"], 1)
