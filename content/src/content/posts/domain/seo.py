"""The publish checklist: completeness and SEO checks (ADR 0011).

Errors block publishing (and saving a published post); warnings are advice shown in the dashboard.
"""

import re
from dataclasses import dataclass
from enum import StrEnum
from typing import TYPE_CHECKING

from content.posts.domain.kinds import KINDS_NEEDING_BODY, Kind
from content.posts.domain.mdx import has_h1

if TYPE_CHECKING:
    from content.posts.domain.post import PostContent

SOCIAL_IMAGE_SIZE = (1200, 630)  # what the site's Open Graph tags declare (profile/scripts/check-seo.mjs)
SEO_TITLE_MAX = 60
SEO_DESCRIPTION_RANGE = (70, 160)
SLUG_COMFORT_MAX = 60
_CODE_FENCE = re.compile(r"^\s{0,3}(`{3,}|~{3,})", re.MULTILINE)


class Level(StrEnum):
    ERROR = "error"
    WARNING = "warning"


@dataclass(frozen=True, slots=True)
class Check:
    code: str
    level: Level
    field: str
    message: str


@dataclass(frozen=True, slots=True)
class ImageInfo:
    width: int | None
    height: int | None
    content_type: str


def checklist(content: PostContent, social_image: ImageInfo | None) -> list[Check]:
    """`social_image` describes the uploaded file behind `seo.social_image_url`, when Content knows it."""
    checks: list[Check] = []

    def error(code: str, field: str, message: str) -> None:
        checks.append(Check(code, Level.ERROR, field, message))

    def warn(code: str, field: str, message: str) -> None:
        checks.append(Check(code, Level.WARNING, field, message))

    # Completeness: what the site needs to render the post correctly.
    if not content.description:
        error(
            "description-missing",
            "description",
            "Add a description; it is the meta description and card text.",
        )
    if not content.topic_ids:
        error("topics-missing", "topic_ids", "Choose at least one topic so readers can find the post.")
    if content.cover is not None and not content.cover.alt:
        error("cover-alt-missing", "cover.alt", "Describe the cover image for screen readers.")
    if content.kind in KINDS_NEEDING_BODY and not content.body_mdx:
        error("body-missing", "body_mdx", "Write the body.")
    if content.kind is Kind.LINK and not content.details.external_url:
        error("link-url-missing", "details.external_url", "A link post needs the URL it points to.")
    if content.kind is Kind.TALK and not (content.details.event_name and content.details.event_date):
        error("event-missing", "details.event_name", "A talk needs the event name and date.")
    if content.kind is Kind.SNIPPET and not _CODE_FENCE.search(content.body_mdx):
        error("snippet-code-missing", "body_mdx", "A snippet needs at least one fenced code block.")

    # SEO advice.
    seo = content.seo
    title = seo.title or content.title
    if len(title) > SEO_TITLE_MAX:
        warn(
            "seo-title-length",
            "seo.title",
            f"Search results cut titles after about {SEO_TITLE_MAX} characters ({len(title)} now).",
        )
    description = seo.description or content.description
    low, high = SEO_DESCRIPTION_RANGE
    if description and not low <= len(description) <= high:
        warn(
            "seo-description-length",
            "seo.description",
            f"Aim for {low}–{high} characters in the meta description ({len(description)} now).",
        )
    if seo.social_image_url is None:
        warn("social-image-missing", "seo.social_image_url", "Add a 1200×630 PNG or JPEG for link previews.")
    else:
        if not seo.social_image_alt:
            warn("social-image-alt-missing", "seo.social_image_alt", "Describe the social image.")
        if (
            social_image is not None
            and social_image.width is not None
            and (social_image.width, social_image.height) != SOCIAL_IMAGE_SIZE
        ):
            warn(
                "social-image-size",
                "seo.social_image_url",
                f"Social images should be 1200×630 ({social_image.width}×{social_image.height} now).",
            )
    if has_h1(content.body_mdx):
        warn("body-has-h1", "body_mdx", "The title is the page's only H1; start body headings at ##.")
    if content.kind is Kind.ARTICLE and content.cover is None:
        warn("cover-missing", "cover", "Articles look better in listings with a cover image.")
    if len(content.slug) > SLUG_COMFORT_MAX:
        warn(
            "slug-length", "slug", f"Short URLs are easier to share (at most {SLUG_COMFORT_MAX} characters)."
        )
    return checks
