from dataclasses import replace
from datetime import timedelta

import pytest

from content.posts.domain.errors import (
    IllegalTransitionError,
    InvalidPostError,
    PostRuleViolationError,
    PublishBlockedError,
    RevisionConflictError,
)
from content.posts.domain.kinds import Status
from content.posts.domain.seo import ImageInfo
from tests.unit.posts.builders import AUTHOR, NOW, RULES, content, draft_post

IMG = ImageInfo(1200, 630, "image/png")


def test_create_starts_as_draft_revision_one() -> None:
    post = draft_post()
    assert post.status is Status.DRAFT
    assert post.revision == 1
    assert post.published_at is None
    assert post.author == AUTHOR
    assert post.reading_minutes == 1
    assert post.created_at == post.updated_at == NOW


def test_create_rejects_invalid_content() -> None:
    with pytest.raises(InvalidPostError) as exc:
        draft_post(slug="Bad Slug")
    assert exc.value.problems[0].code == "slug-format"


def test_drafts_may_be_incomplete() -> None:
    assert draft_post(description="", topic_ids=()).status is Status.DRAFT


def test_publish_defaults_to_now() -> None:
    later = NOW + timedelta(hours=1)
    post = draft_post().publish(now=later, at=None, social_image=IMG)
    assert post.status is Status.PUBLISHED
    assert post.published_at == later
    assert post.updated_at == later
    assert post.revision == 2


def test_publish_can_backdate_but_not_schedule() -> None:
    past = NOW - timedelta(days=400)
    assert draft_post().publish(now=NOW, at=past, social_image=IMG).published_at == past
    with pytest.raises(PostRuleViolationError, match="future"):
        draft_post().publish(now=NOW, at=NOW + timedelta(minutes=1), social_image=IMG)


def test_publish_blocked_by_errors() -> None:
    with pytest.raises(PublishBlockedError) as exc:
        draft_post(description="").publish(now=NOW, at=None, social_image=IMG)
    assert [c.code for c in exc.value.checks] == ["description-missing"]


def test_publish_twice_is_illegal() -> None:
    post = draft_post().publish(now=NOW, at=None, social_image=IMG)
    with pytest.raises(IllegalTransitionError):
        post.publish(now=NOW, at=None, social_image=IMG)


def test_unpublish_draft_is_illegal() -> None:
    with pytest.raises(IllegalTransitionError):
        draft_post().unpublish(now=NOW)


def test_republish_keeps_first_published_at() -> None:
    first = draft_post().publish(now=NOW, at=None, social_image=IMG)
    later = NOW + timedelta(days=3)
    again = first.unpublish(now=later).publish(now=later, at=None, social_image=IMG)
    assert again.published_at == NOW


def test_revise_checks_revision() -> None:
    post = draft_post()
    with pytest.raises(RevisionConflictError):
        post.revise(content(title="New"), expected_revision=7, now=NOW, rules=RULES, social_image=IMG)
    revised = post.revise(content(title="New"), expected_revision=1, now=NOW, rules=RULES, social_image=IMG)
    assert revised.content.title == "New"
    assert revised.revision == 2


def test_revising_a_published_post_must_keep_it_publishable() -> None:
    post = draft_post().publish(now=NOW, at=None, social_image=IMG)
    with pytest.raises(PublishBlockedError):
        post.revise(content(description=""), expected_revision=2, now=NOW, rules=RULES, social_image=IMG)


def test_reading_time_recomputed_on_revise() -> None:
    post = draft_post()
    longer = replace(content(), body_mdx="word " * 900)
    assert (
        post.revise(longer, expected_revision=1, now=NOW, rules=RULES, social_image=IMG).reading_minutes == 4
    )
