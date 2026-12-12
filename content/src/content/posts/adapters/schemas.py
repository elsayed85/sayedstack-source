"""Request and response models of the posts API, and their mapping to and from the domain."""

import uuid
from datetime import date, datetime
from typing import Annotated

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from content.posts.application.catalog import (
    ListedPost,
    PublishedPost,
    PublishedRef,
    SeriesDetail,
    SeriesNavigation,
    TermCount,
    TranslationRef,
)
from content.posts.application.posts import CheckedPost
from content.posts.domain.kinds import Kind, Lang, Status
from content.posts.domain.post import Cover, KindFields, Post, PostContent, Seo, SeriesPlacement
from content.posts.domain.seo import Check, Level
from content.posts.domain.taxonomy import Series, Term, Topic, Translation

# Generous input bounds: the domain enforces the real limits with friendly messages; these stop abuse.
Short = Annotated[str, Field(max_length=2000)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CoverIn(Input):
    url: Short
    alt: Short = ""
    credit: Short | None = None
    caption: Short | None = None


class SeoIn(Input):
    title: Short | None = None
    description: Short | None = None
    social_image_url: Short | None = None
    social_image_alt: Short | None = None
    canonical_url: Short | None = None
    noindex: bool = False


class DetailsIn(Input):
    external_url: Short | None = None
    event_name: Short | None = None
    event_date: date | None = None
    slides_url: Short | None = None
    video_url: Short | None = None


class SeriesPlacementIn(Input):
    series_id: uuid.UUID
    position: int = Field(ge=1, le=1000)


class SeriesOrderIn(Input):
    lang: Lang
    post_ids: list[uuid.UUID] = Field(
        max_length=1000, description="Every post of the series in this language, each once, in the new order."
    )


class PostIn(Input):
    kind: Kind
    lang: Lang
    slug: Short
    title: Short
    description: Short = ""
    body_mdx: Annotated[str, Field(max_length=400_000)] = ""
    translation_key: Short | None = None
    tags: Annotated[list[Short], Field(max_length=50)] = []
    topic_ids: Annotated[list[uuid.UUID], Field(max_length=20)] = []
    cover: CoverIn | None = None
    seo: SeoIn = SeoIn()
    details: DetailsIn = DetailsIn()
    series: SeriesPlacementIn | None = None

    def to_content(self) -> PostContent:
        return PostContent(
            kind=self.kind,
            lang=self.lang,
            slug=self.slug,
            title=self.title,
            description=self.description,
            body_mdx=self.body_mdx,
            translation_key=self.translation_key,
            tags=tuple(self.tags),
            topic_ids=tuple(self.topic_ids),
            cover=Cover(**self.cover.model_dump()) if self.cover else None,
            seo=Seo(**self.seo.model_dump()),
            details=KindFields(**self.details.model_dump()),
            series=SeriesPlacement(self.series.series_id, self.series.position) if self.series else None,
        )


class PostReplaceIn(PostIn):
    revision: int = Field(description="The revision you edited; a newer one on the server answers 409.")


class PreviewIn(Input):
    post_id: uuid.UUID | None = Field(
        None, description="The post being edited, if saved. A published post keeps its date in the preview."
    )
    post: PostIn = Field(description="The post as it is being written. Publishing rules are not checked.")


class PreviewOut(BaseModel):
    id: str = Field(description="Unguessable. The site renders the preview at `/preview/{id}`.")
    expires_at: datetime


class PublishIn(Input):
    published_at: AwareDatetime | None = Field(
        None,
        description="Backdate the post (for example when it was first published elsewhere). Never future.",
    )


class CoverOut(BaseModel):
    url: str
    alt: str
    credit: str | None
    caption: str | None


class SeoOut(BaseModel):
    title: str | None
    description: str | None
    social_image_url: str | None
    social_image_alt: str | None
    canonical_url: str | None
    noindex: bool


class DetailsOut(BaseModel):
    external_url: str | None
    event_name: str | None
    event_date: date | None
    slides_url: str | None
    video_url: str | None


class SeriesPlacementOut(BaseModel):
    series_id: uuid.UUID
    position: int


class AuthorOut(BaseModel):
    name: str
    login: str
    picture: str | None


class CheckOut(BaseModel):
    code: str
    level: Level
    field: str
    message: str


def check_out(c: Check) -> CheckOut:
    return CheckOut(code=c.code, level=c.level, field=c.field, message=c.message)


class AdminPostSummaryOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    lang: Lang
    slug: str
    title: str
    status: Status
    revision: int
    topic_ids: list[uuid.UUID]
    tags: list[str]
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
    translation_key: str | None
    series: SeriesPlacementOut | None


class AdminPostOut(AdminPostSummaryOut):
    description: str
    body_mdx: str
    cover: CoverOut | None
    seo: SeoOut
    details: DetailsOut
    series: SeriesPlacementOut | None
    reading_minutes: int
    author: AuthorOut
    checks: list[CheckOut] = Field(description="Publish checklist: errors block publishing, warnings advise.")


def _cover(c: Cover | None) -> CoverOut | None:
    return CoverOut(url=c.url, alt=c.alt, credit=c.credit, caption=c.caption) if c else None


def _details(d: KindFields) -> DetailsOut:
    return DetailsOut(
        external_url=d.external_url,
        event_name=d.event_name,
        event_date=d.event_date,
        slides_url=d.slides_url,
        video_url=d.video_url,
    )


def admin_summary(p: Post) -> AdminPostSummaryOut:
    c = p.content
    return AdminPostSummaryOut(
        id=p.id,
        kind=c.kind,
        lang=c.lang,
        slug=c.slug,
        title=c.title,
        status=p.status,
        revision=p.revision,
        topic_ids=list(c.topic_ids),
        tags=list(c.tags),
        published_at=p.published_at,
        created_at=p.created_at,
        updated_at=p.updated_at,
        translation_key=c.translation_key,
        series=SeriesPlacementOut(series_id=c.series.series_id, position=c.series.position)
        if c.series
        else None,
    )


def admin_post(checked: CheckedPost) -> AdminPostOut:
    p, c = checked.post, checked.post.content
    return AdminPostOut(
        **admin_summary(p).model_dump(),
        description=c.description,
        body_mdx=c.body_mdx,
        cover=_cover(c.cover),
        seo=SeoOut(
            title=c.seo.title,
            description=c.seo.description,
            social_image_url=c.seo.social_image_url,
            social_image_alt=c.seo.social_image_alt,
            canonical_url=c.seo.canonical_url,
            noindex=c.seo.noindex,
        ),
        details=_details(c.details),
        reading_minutes=p.reading_minutes,
        author=AuthorOut(name=p.author.name, login=p.author.login, picture=p.author.picture),
        checks=[check_out(x) for x in checked.checks],
    )


class PageOut[T](BaseModel):
    items: list[T]
    next_cursor: str | None = Field(description="Pass as `cursor` for the next page; null on the last page.")


# Public read models


class TermRefOut(BaseModel):
    slug: str
    name: str


class PublicSeoOut(BaseModel):
    """Effective values: SEO title and description fall back to the post's title and description."""

    title: str
    description: str
    social_image_url: str | None
    social_image_alt: str | None
    canonical_url: str | None
    noindex: bool


class PublicPostOut(BaseModel):
    id: uuid.UUID
    kind: Kind
    lang: Lang
    slug: str
    translation_key: str | None
    title: str
    description: str
    body_mdx: str | None = Field(description="Null in listings unless `fields=full`.")
    tags: list[str]
    topics: list[TermRefOut]
    cover: CoverOut | None
    seo: PublicSeoOut
    details: DetailsOut
    reading_minutes: int
    author: AuthorOut
    published_at: datetime
    updated_at: datetime


class PostRefOut(BaseModel):
    lang: Lang
    slug: str
    title: str


class SeriesNavigationOut(BaseModel):
    slug: str
    name: str
    position: int
    total: int
    previous: PostRefOut | None
    next: PostRefOut | None


class PostTranslationOut(BaseModel):
    id: uuid.UUID
    lang: Lang
    slug: str


class PublicPostDetailOut(PublicPostOut):
    series: SeriesNavigationOut | None
    related: list[PublicPostOut]
    translations: list[PostTranslationOut] = Field(
        description="The other published posts sharing this post's `translation_key`; empty when none."
    )


class PublicPostRefOut(BaseModel):
    """A published post found by id: the public fields without the body, plus its translations (ADR 0019)."""

    id: uuid.UUID
    kind: Kind
    lang: Lang
    slug: str
    translation_key: str | None
    title: str
    description: str
    tags: list[str]
    topics: list[TermRefOut]
    cover: CoverOut | None
    seo: PublicSeoOut
    details: DetailsOut
    reading_minutes: int
    author: AuthorOut
    published_at: datetime
    updated_at: datetime
    translations: list[PostTranslationOut]


def public_post_ref(ref: PublishedRef) -> PublicPostRefOut:
    fields = public_post(ref.listed, with_body=False).model_dump(exclude={"body_mdx"})
    return PublicPostRefOut(**fields, translations=[_translation(t) for t in ref.translations])


def _translation(t: TranslationRef) -> PostTranslationOut:
    return PostTranslationOut(id=t.id, lang=t.lang, slug=t.slug)


def public_post(listed: ListedPost, *, with_body: bool) -> PublicPostOut:
    p, c = listed.post, listed.post.content
    assert p.published_at is not None
    return PublicPostOut(
        id=p.id,
        kind=c.kind,
        lang=c.lang,
        slug=c.slug,
        translation_key=c.translation_key,
        title=c.title,
        description=c.description,
        body_mdx=c.body_mdx if with_body else None,
        tags=list(c.tags),
        topics=[TermRefOut(slug=t.slug, name=t.name) for t in listed.topics],
        cover=_cover(c.cover),
        seo=PublicSeoOut(
            title=c.seo.title or c.title,
            description=c.seo.description or c.description,
            social_image_url=c.seo.social_image_url,
            social_image_alt=c.seo.social_image_alt,
            canonical_url=c.seo.canonical_url,
            noindex=c.seo.noindex,
        ),
        details=_details(c.details),
        reading_minutes=p.reading_minutes,
        author=AuthorOut(name=p.author.name, login=p.author.login, picture=p.author.picture),
        published_at=p.published_at,
        updated_at=p.updated_at,
    )


def _nav(n: SeriesNavigation | None) -> SeriesNavigationOut | None:
    if n is None:
        return None

    def ref(r: object) -> PostRefOut | None:
        return PostRefOut.model_validate(r, from_attributes=True) if r is not None else None

    return SeriesNavigationOut(
        slug=n.slug,
        name=n.name,
        position=n.position,
        total=n.total,
        previous=ref(n.previous),
        next=ref(n.next),
    )


def public_post_detail(published: PublishedPost) -> PublicPostDetailOut:
    return PublicPostDetailOut(
        **public_post(published.listed, with_body=True).model_dump(),
        series=_nav(published.series),
        related=[public_post(r, with_body=False) for r in published.related],
        translations=[_translation(t) for t in published.translations],
    )


# Topics and series


class TranslationIn(Input):
    name: Annotated[str, Field(max_length=500)]
    description: Annotated[str, Field(max_length=2000)] = ""


class TermIn(Input):
    slug: Short
    translations: dict[Lang, TranslationIn]

    def to_domain(self) -> dict[Lang, Translation]:
        return {lang: Translation(t.name, t.description) for lang, t in self.translations.items()}


class TranslationOut(BaseModel):
    name: str
    description: str


class TermOut(BaseModel):
    id: uuid.UUID
    slug: str
    translations: dict[Lang, TranslationOut]
    created_at: datetime
    updated_at: datetime


def term_out(t: Term) -> TermOut:
    return TermOut(
        id=t.id,
        slug=t.slug,
        translations={
            lang: TranslationOut(name=x.name, description=x.description) for lang, x in t.translations.items()
        },
        created_at=t.created_at,
        updated_at=t.updated_at,
    )


class PublicTermOut(BaseModel):
    slug: str
    name: str
    description: str
    post_count: int = Field(description="Published posts (in `lang` when given).")


def public_term(tc: TermCount[Topic] | TermCount[Series], lang: Lang | None) -> PublicTermOut:
    text = tc.term.text(lang or Lang.EN)
    return PublicTermOut(
        slug=tc.term.slug, name=text.name, description=text.description, post_count=tc.post_count
    )


class SeriesDetailOut(BaseModel):
    slug: str
    name: str
    description: str
    parts: list[PublicPostOut]


def series_detail(d: SeriesDetail, lang: Lang) -> SeriesDetailOut:
    text = d.series.text(lang)
    return SeriesDetailOut(
        slug=d.series.slug,
        name=text.name,
        description=text.description,
        parts=[public_post(p, with_body=False) for p in d.parts],
    )
