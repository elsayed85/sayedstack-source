from datetime import UTC, datetime

import pytest

from ask.topics.domain.topic import InvalidTopicError, Topic, Translation

NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
EN = {"en": Translation("Career", "Jobs and growth")}


def test_topic_requires_en_and_slug_shape() -> None:
    for slug in ("Career", "career--x", "-career", "a" * 61, ""):
        with pytest.raises(InvalidTopicError) as exc:
            Topic.create(slug=slug, translations=EN, now=NOW)
        assert exc.value.field == "slug"
    with pytest.raises(InvalidTopicError) as exc:
        Topic.create(slug="career", translations={"de": Translation("Karriere", None)}, now=NOW)
    assert exc.value.field == "translations.en"
    with pytest.raises(InvalidTopicError) as exc:
        Topic.create(slug="career", translations={**EN, "fr": Translation("Carrière", None)}, now=NOW)
    assert exc.value.field == "translations.fr"
    with pytest.raises(InvalidTopicError) as exc:
        Topic.create(slug="career", translations={"en": Translation("  ", None)}, now=NOW)
    assert exc.value.field == "translations.en.name"
    assert Topic.create(slug="ai-agents-2", translations=EN, now=NOW).slug == "ai-agents-2"


def test_names_are_trimmed_and_limited() -> None:
    topic = Topic.create(slug="career", translations={"en": Translation(" Career ", "  ")}, now=NOW)
    assert topic.translations["en"] == Translation("Career", None)
    with pytest.raises(InvalidTopicError):
        Topic.create(slug="career", translations={"en": Translation("x" * 61, None)}, now=NOW)
    with pytest.raises(InvalidTopicError):
        Topic.create(slug="career", translations={"en": Translation("Career", "x" * 301)}, now=NOW)


def test_public_topic_name_in_requested_lang_falls_back_to_en() -> None:
    topic = Topic.create(slug="career", translations={**EN, "de": Translation("Karriere", None)}, now=NOW)
    assert topic.in_lang("de").name == "Karriere"
    assert topic.in_lang("ar") == EN["en"]


def test_update_keeps_id_and_created_at() -> None:
    topic = Topic.create(slug="career", translations=EN, now=NOW)
    later = datetime(2026, 12, 7, tzinfo=UTC)
    changed = topic.update(slug="work", translations=EN, now=later)
    assert (changed.id, changed.created_at, changed.updated_at, changed.slug) == (
        topic.id,
        NOW,
        later,
        "work",
    )
