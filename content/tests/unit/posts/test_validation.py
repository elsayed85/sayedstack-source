import uuid

import pytest

from content.posts.domain.errors import InvalidPostError
from content.posts.domain.kinds import Kind
from content.posts.domain.post import Cover, KindFields, Seo, SeriesPlacement, normalize
from content.posts.domain.rules import validate_content
from tests.unit.posts.builders import MEDIA, RULES, content, talk_fields


def codes(**overrides: object) -> set[str]:
    return {p.code for p in validate_content(normalize(content(**overrides)), RULES)}


def test_valid_article_has_no_problems() -> None:
    assert codes() == set()


@pytest.mark.parametrize("slug", ["Agent", "agent_boundaries", "-agent", "agent--x", "a" * 81, ""])
def test_slug_format(slug: str) -> None:
    assert "slug-format" in codes(slug=slug)


@pytest.mark.parametrize("slug", ["articles", "notes", "snippets", "talks", "links", "topics", "series"])
def test_site_listing_names_are_reserved(slug: str) -> None:
    assert codes(slug=slug) == {"slug-reserved"}


@pytest.mark.parametrize("slug", ["article", "series-intro", "my-notes", "topics-2"])
def test_slugs_near_reserved_names_are_allowed(slug: str) -> None:
    assert "slug-reserved" not in codes(slug=slug)


def test_title_is_required_and_single_line() -> None:
    assert "title-length" in codes(title="   ")
    assert normalize(content(title="  Two\n  lines  ")).title == "Two lines"


def test_lengths() -> None:
    assert "title-length" in codes(title="x" * 121)
    assert "description-length" in codes(description="x" * 301)
    assert "body-length" in codes(body_mdx="x" * 200_001)


def test_tags_normalised_and_limited() -> None:
    normalized = normalize(content(tags=(" AI agents ", "ai agents", "Engineering", "")))
    assert normalized.tags == ("AI agents", "Engineering")
    assert "tags-count" in codes(tags=tuple(f"t{i}" for i in range(11)))
    assert "tag-length" in codes(tags=("x" * 41,))


def test_topics_at_most_three_and_deduplicated() -> None:
    a, b, c, d = (uuid.uuid7() for _ in range(4))
    assert normalize(content(topic_ids=(a, a, b))).topic_ids == (a, b)
    assert "topics-count" in codes(topic_ids=(a, b, c, d))


def test_image_urls_must_be_media_or_site_paths() -> None:
    assert codes(cover=Cover(url="/images/blog/x.svg", alt="x")) == set()
    assert "image-url" in codes(cover=Cover(url="https://evil.test/x.png", alt="x"))
    assert "image-url" in codes(cover=Cover(url="//evil.test/x.png", alt="x"))
    assert "image-url" in codes(cover=Cover(url="javascript:alert(1)", alt="x"))


def test_social_image_must_be_png_or_jpeg() -> None:
    assert "social-image-format" in codes(seo=Seo(social_image_url=f"{MEDIA}/a.webp"))
    assert codes(seo=Seo(social_image_url=f"{MEDIA}/a.JPG")) == set()


def test_canonical_must_be_https() -> None:
    assert "url-format" in codes(seo=Seo(canonical_url="http://dev.to/x"))
    assert codes(seo=Seo(canonical_url="https://dev.to/sayed/x")) == set()


def test_kind_fields_only_where_they_belong() -> None:
    assert "field-not-allowed-for-kind" in codes(details=KindFields(external_url="https://x.test"))
    assert codes(kind=Kind.LINK, details=KindFields(external_url="https://x.test")) == set()
    assert codes(kind=Kind.TALK, details=talk_fields(slides_url="https://x.test/s")) == set()
    assert "field-not-allowed-for-kind" in codes(kind=Kind.NOTE, details=talk_fields())


def test_series_position_positive() -> None:
    assert "series-position" in codes(series=SeriesPlacement(series_id=uuid.uuid7(), position=0))


def test_mdx_problems_reported_on_body() -> None:
    problems = validate_content(normalize(content(body_mdx="import X from 'y';\n")), RULES)
    assert [(p.field, p.code) for p in problems] == [("body_mdx", "mdx-import-export")]


def test_invalid_post_error_carries_problems() -> None:
    err = InvalidPostError([])
    assert err.problems == []


def test_normalize_trims_and_uses_lf() -> None:
    n = normalize(content(body_mdx="a\r\nb\r\n", description="  d  ", translation_key="  "))
    assert n.body_mdx == "a\nb\n"
    assert n.description == "d"
    assert n.translation_key is None
