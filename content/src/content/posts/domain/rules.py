"""Format rules enforced on every save (drafts included). Completeness is the checklist's job (seo.py)."""

import re
from dataclasses import dataclass
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

from content.posts.domain.errors import FieldProblem
from content.posts.domain.kinds import KIND_FIELDS
from content.posts.domain.mdx import check_mdx

if TYPE_CHECKING:
    from content.posts.domain.post import PostContent

SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
TRANSLATION_KEY = re.compile(r"^[A-Za-z0-9._-]+$")
SOCIAL_IMAGE_EXT = re.compile(r"\.(png|jpe?g)$", re.IGNORECASE)
# The site's listing routes under /blog/ (ADR 0014): a post with one of these slugs could never be reached.
RESERVED_SLUGS = frozenset({"articles", "notes", "snippets", "talks", "links", "topics", "series"})

MAX_SLUG = 80
MAX_TITLE = 120
MAX_DESCRIPTION = 300
MAX_BODY = 200_000
MAX_TAGS = 10
MAX_TAG = 40
MAX_TOPICS = 3
MAX_SHORT_TEXT = 300
MAX_SEO_TITLE = 120
MAX_SEO_DESCRIPTION = 320
MAX_URL = 2000


@dataclass(frozen=True, slots=True)
class ContentRules:
    """Configuration the rules need: allowed MDX components and where images may live."""

    allowed_components: frozenset[str]
    image_url_prefixes: tuple[str, ...]


def is_https_url(value: str) -> bool:
    parts = urlsplit(value)
    return parts.scheme == "https" and bool(parts.netloc) and len(value) <= MAX_URL


def is_allowed_image_url(value: str, rules: ContentRules) -> bool:
    """Uploaded media, or a root-relative path on the site itself (for posts migrated from git)."""
    if value.startswith("/") and not value.startswith("//") and "\\" not in value:
        return len(value) <= MAX_URL
    return any(value.startswith(prefix) for prefix in rules.image_url_prefixes) and is_https_url(value)


def _slug_problems(slug: str) -> list[FieldProblem]:
    if not SLUG.match(slug) or len(slug) > MAX_SLUG:
        message = f"Use lowercase letters, digits and single hyphens, at most {MAX_SLUG} characters."
        return [FieldProblem("slug", "slug-format", message)]
    if slug in RESERVED_SLUGS:
        return [
            FieldProblem(
                "slug", "slug-reserved", f"'{slug}' is a listing page on the site; pick another slug."
            )
        ]
    return []


def validate_content(content: PostContent, rules: ContentRules) -> list[FieldProblem]:
    problems: list[FieldProblem] = []

    def add(field: str, code: str, message: str) -> None:
        problems.append(FieldProblem(field, code, message))

    problems.extend(_slug_problems(content.slug))
    if not content.title or len(content.title) > MAX_TITLE:
        add("title", "title-length", f"A title is required, at most {MAX_TITLE} characters.")
    if len(content.description) > MAX_DESCRIPTION:
        add("description", "description-length", f"At most {MAX_DESCRIPTION} characters.")
    if len(content.body_mdx) > MAX_BODY:
        add("body_mdx", "body-length", f"At most {MAX_BODY} characters.")
    if content.translation_key is not None and (
        not TRANSLATION_KEY.match(content.translation_key) or len(content.translation_key) > MAX_SLUG
    ):
        add(
            "translation_key",
            "translation-key-format",
            "Letters, digits, '.', '_' or '-', at most 80 characters.",
        )
    if len(content.tags) > MAX_TAGS:
        add("tags", "tags-count", f"At most {MAX_TAGS} tags.")
    if any(len(tag) > MAX_TAG for tag in content.tags):
        add("tags", "tag-length", f"Each tag has at most {MAX_TAG} characters.")
    if len(content.topic_ids) > MAX_TOPICS:
        add("topic_ids", "topics-count", f"At most {MAX_TOPICS} topics.")

    if content.cover is not None:
        if not is_allowed_image_url(content.cover.url, rules):
            add("cover.url", "image-url", "Use an uploaded media URL or a path on the site.")
        for name in ("alt", "credit", "caption"):
            value = getattr(content.cover, name)
            if value and len(value) > MAX_SHORT_TEXT:
                add(f"cover.{name}", "text-length", f"At most {MAX_SHORT_TEXT} characters.")

    seo = content.seo
    if seo.title and len(seo.title) > MAX_SEO_TITLE:
        add("seo.title", "text-length", f"At most {MAX_SEO_TITLE} characters.")
    if seo.description and len(seo.description) > MAX_SEO_DESCRIPTION:
        add("seo.description", "text-length", f"At most {MAX_SEO_DESCRIPTION} characters.")
    if seo.social_image_url is not None:
        if not is_allowed_image_url(seo.social_image_url, rules):
            add("seo.social_image_url", "image-url", "Use an uploaded media URL or a path on the site.")
        if not SOCIAL_IMAGE_EXT.search(urlsplit(seo.social_image_url).path):
            add("seo.social_image_url", "social-image-format", "Social images must be PNG or JPEG.")
    if seo.social_image_alt and len(seo.social_image_alt) > MAX_SHORT_TEXT:
        add("seo.social_image_alt", "text-length", f"At most {MAX_SHORT_TEXT} characters.")
    if seo.canonical_url is not None and not is_https_url(seo.canonical_url):
        add("seo.canonical_url", "url-format", "Use an absolute https URL.")

    details = content.details
    for name in sorted(details.set_names() - KIND_FIELDS[content.kind]):
        add(f"details.{name}", "field-not-allowed-for-kind", f"A {content.kind} post has no {name}.")
    for name in ("external_url", "slides_url", "video_url"):
        value = getattr(details, name)
        if value is not None and not is_https_url(value):
            add(f"details.{name}", "url-format", "Use an absolute https URL.")
    if details.event_name and len(details.event_name) > MAX_SHORT_TEXT:
        add("details.event_name", "text-length", f"At most {MAX_SHORT_TEXT} characters.")

    if content.series is not None and not 1 <= content.series.position <= 1000:
        add("series.position", "series-position", "Positions start at 1.")

    problems.extend(check_mdx(content.body_mdx, rules.allowed_components))
    return problems
