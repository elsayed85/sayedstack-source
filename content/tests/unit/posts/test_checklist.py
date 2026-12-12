from dataclasses import replace

from content.posts.domain.kinds import Kind
from content.posts.domain.post import Cover, KindFields, Seo, normalize
from content.posts.domain.seo import ImageInfo, Level, checklist
from tests.unit.posts.builders import MEDIA, content, talk_fields

OK_IMAGE = ImageInfo(width=1200, height=630, content_type="image/png")


def results(image: ImageInfo | None = OK_IMAGE, **overrides: object) -> dict[str, Level]:
    return {c.code: c.level for c in checklist(normalize(content(**overrides)), image)}


def test_complete_article_has_no_checks() -> None:
    assert results() == {}


def test_blocking_errors() -> None:
    assert results(description="")["description-missing"] is Level.ERROR
    assert results(topic_ids=())["topics-missing"] is Level.ERROR
    assert results(cover=Cover(url=f"{MEDIA}/c.png", alt=""))["cover-alt-missing"] is Level.ERROR
    assert results(body_mdx="")["body-missing"] is Level.ERROR
    assert results(kind=Kind.LINK, body_mdx="", cover=None)["link-url-missing"] is Level.ERROR
    assert results(kind=Kind.TALK, details=talk_fields(event_date=None))["event-missing"] is Level.ERROR
    assert results(kind=Kind.SNIPPET, cover=None)["snippet-code-missing"] is Level.ERROR


def test_link_and_talk_may_have_empty_body() -> None:
    link = results(kind=Kind.LINK, body_mdx="", cover=None, details=KindFields(external_url="https://x.test"))
    assert "body-missing" not in link


def test_warnings() -> None:
    assert results(title="x" * 61)["seo-title-length"] is Level.WARNING
    assert "seo-title-length" not in results(
        title="x" * 61, seo=replace(content().seo, title="Short and good")
    )
    assert results(description="Too short.")["seo-description-length"] is Level.WARNING
    assert results(seo=Seo())["social-image-missing"] is Level.WARNING
    no_alt = Seo(social_image_url=f"{MEDIA}/s.png")
    assert results(seo=no_alt)["social-image-alt-missing"] is Level.WARNING
    small = ImageInfo(width=800, height=600, content_type="image/png")
    assert results(image=small)["social-image-size"] is Level.WARNING
    assert results(body_mdx="# Big title\n\nText.\n")["body-has-h1"] is Level.WARNING
    assert results(cover=None)["cover-missing"] is Level.WARNING
    assert results(slug="a-" * 31 + "x")["slug-length"] is Level.WARNING


def test_unknown_social_image_size_is_not_a_warning() -> None:
    assert "social-image-size" not in results(image=None)


def test_notes_do_not_need_a_cover() -> None:
    assert "cover-missing" not in results(kind=Kind.NOTE, cover=None)
