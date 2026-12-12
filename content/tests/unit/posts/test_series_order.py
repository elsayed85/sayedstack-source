"""Ordering a series' posts (ADR 0017): the rules, without a database."""

import uuid
from dataclasses import replace
from datetime import timedelta

import pytest

from content.posts.domain.errors import SeriesOrderMismatchError
from content.posts.domain.post import Post, SeriesPlacement, order_series
from tests.unit.posts.builders import NOW, draft_post

SERIES = uuid.UUID("0193f3c4-0000-7000-8000-00000000bbbb")
LATER = NOW + timedelta(minutes=5)


def part(position: int) -> Post:
    post = draft_post(slug=f"part-{position}", series=SeriesPlacement(SERIES, position))
    return replace(post, id=uuid.uuid4())


def test_renumbers_from_one_in_the_given_order() -> None:
    a, b, c = part(1), part(2), part(3)
    result = order_series([a, b, c], [c.id, a.id, b.id], now=LATER)
    assert [(p.id, p.content.series.position if p.content.series else None) for p in result] == [
        (c.id, 1),
        (a.id, 2),
        (b.id, 3),
    ]


def test_only_moved_posts_get_a_new_revision_and_time() -> None:
    a, b = part(1), part(2)
    first, second = order_series([a, b], [a.id, b.id], now=LATER)
    assert (first.revision, first.updated_at) == (a.revision, a.updated_at)
    assert (second.revision, second.updated_at) == (b.revision, b.updated_at)
    moved = order_series([a, b], [b.id, a.id], now=LATER)
    assert [(p.revision, p.updated_at) for p in moved] == [(b.revision + 1, LATER), (a.revision + 1, LATER)]


@pytest.mark.parametrize("ids", ["missing", "extra", "duplicate"])
def test_ids_must_match_the_series_exactly(ids: str) -> None:
    a, b = part(1), part(2)
    given = {
        "missing": [a.id],
        "extra": [a.id, b.id, uuid.uuid4()],
        "duplicate": [a.id, a.id, b.id],
    }[ids]
    with pytest.raises(SeriesOrderMismatchError):
        order_series([a, b], given, now=LATER)
