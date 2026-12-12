"""HTTP routes of the posts module (public catalog and admin), and domain-error → problem mapping."""

import uuid
from collections.abc import Callable
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Path, Query, Response

from content.platform.api import ADMIN_SCOPE, PREFIX, Paging
from content.platform.errors import Problem
from content.platform.security.verifier import Principal
from content.posts.adapters import schemas as s
from content.posts.application.catalog import Catalog, PublicFilter
from content.posts.application.errors import (
    ConflictError,
    InUseError,
    NotAllowedError,
    NotFoundError,
    UnknownReferenceError,
)
from content.posts.application.ports import AdminPostFilter
from content.posts.application.posts import Editor, PostService
from content.posts.application.previews import Preview, PreviewService
from content.posts.application.taxonomy import TermService
from content.posts.domain.errors import (
    IllegalTransitionError,
    InvalidPostError,
    PostRuleViolationError,
    PublishBlockedError,
    RevisionConflictError,
    SeriesOrderMismatchError,
)
from content.posts.domain.kinds import Kind, Lang, Status
from content.posts.domain.post import Author
from content.posts.domain.taxonomy import Series, Topic


def editor(principal: Principal) -> Editor:
    return Editor(
        author=Author(
            sub=principal.sub, name=principal.name, login=principal.login, picture=principal.picture
        ),
        scopes=principal.scopes,
    )


PreviewId = Annotated[str, Path(max_length=100)]
PREVIEW_HEADERS = {"Cache-Control": "no-store", "X-Robots-Tag": "noindex"}


def preview_out(p: Preview) -> s.PreviewOut:
    return s.PreviewOut(id=p.id, expires_at=p.expires_at)


def public_router(catalog: Catalog, previews: PreviewService) -> APIRouter:
    router = APIRouter(prefix=PREFIX, tags=["public"])

    @router.get("/posts", summary="Published posts, newest first")
    async def list_posts(
        page: Paging,
        lang: Lang | None = None,
        kind: Kind | None = None,
        topic: Annotated[str | None, Query(max_length=80, description="Topic slug")] = None,
        tag: Annotated[str | None, Query(max_length=40)] = None,
        series: Annotated[str | None, Query(max_length=80, description="Series slug")] = None,
        fields: Literal["summary", "full"] = "summary",
    ) -> s.PageOut[s.PublicPostOut]:
        result = await catalog.list_posts(
            PublicFilter(lang=lang, kind=kind, topic=topic, tag=tag, series=series), page
        )
        return s.PageOut(
            items=[s.public_post(i, with_body=fields == "full") for i in result.items],
            next_cursor=result.next_cursor,
        )

    # Declared before /posts/{lang}/{slug}, which would otherwise read "by-id" as a language.
    @router.get(
        "/posts/by-id/{post_id}",
        summary="A published post's summary and translations, by id (ADR 0019)",
        description="Ask checks post references with it; the site resolves `/blog/p/{id}` with it.",
    )
    async def get_post_by_id(post_id: uuid.UUID) -> s.PublicPostRefOut:
        return s.public_post_ref(await catalog.published_by_id(post_id))

    @router.get("/posts/{lang}/{slug}", summary="One published post with series navigation and related posts")
    async def get_post(lang: Lang, slug: str) -> s.PublicPostDetailOut:
        return s.public_post_detail(await catalog.get_post(lang, slug))

    @router.get("/topics", summary="Topics with their number of published posts")
    async def list_topics(lang: Lang | None = None) -> list[s.PublicTermOut]:
        return [s.public_term(t, lang) for t in await catalog.topics(lang)]

    @router.get("/series", summary="Series with their number of published parts")
    async def list_series(lang: Lang | None = None) -> list[s.PublicTermOut]:
        return [s.public_term(t, lang) for t in await catalog.series_list(lang)]

    @router.get("/series/{lang}/{slug}", summary="A series and its published parts in order")
    async def get_series(lang: Lang, slug: str) -> s.SeriesDetailOut:
        return s.series_detail(await catalog.series_detail(lang, slug), lang)

    @router.get(
        "/previews/{preview_id}",
        summary="A draft preview, shaped like a published post (ADR 0018). The id is the permission.",
    )
    async def get_preview(preview_id: PreviewId, response: Response) -> s.PublicPostDetailOut:
        response.headers.update(PREVIEW_HEADERS)
        return s.public_post_detail(await previews.read(preview_id))

    return router


def admin_router(
    posts: PostService,
    previews: PreviewService,
    topics: TermService[Topic],
    series: TermService[Series],
    require: Callable[[str], Callable[..., Any]],
) -> APIRouter:
    require_admin = require(ADMIN_SCOPE)
    Admin = Annotated[Principal, Depends(require_admin)]  # noqa: N806 (a type alias)
    # Router-level dependency: no admin route can forget the scope check. FastAPI runs it once per request
    # even when a route also asks for the principal.
    router = APIRouter(prefix=f"{PREFIX}/admin", tags=["admin"], dependencies=[Depends(require_admin)])

    @router.get("/posts", summary="All posts, most recently changed first")
    async def list_posts(
        page: Paging,
        status: Status | None = None,
        kind: Kind | None = None,
        lang: Lang | None = None,
        topic_id: uuid.UUID | None = None,
        series_id: uuid.UUID | None = None,
    ) -> s.PageOut[s.AdminPostSummaryOut]:
        result = await posts.list(
            AdminPostFilter(status=status, kind=kind, lang=lang, topic_id=topic_id, series_id=series_id), page
        )
        return s.PageOut(items=[s.admin_summary(p) for p in result.items], next_cursor=result.next_cursor)

    @router.post("/posts", status_code=201, summary="Create a draft")
    async def create_post(principal: Admin, body: s.PostIn) -> s.AdminPostOut:
        return s.admin_post(await posts.create(editor(principal), body.to_content()))

    @router.get("/posts/{post_id}", summary="A post with its publish checklist")
    async def get_post(post_id: uuid.UUID) -> s.AdminPostOut:
        return s.admin_post(await posts.get(post_id))

    @router.put("/posts/{post_id}", summary="Replace a post's content (send the revision you edited)")
    async def replace_post(principal: Admin, post_id: uuid.UUID, body: s.PostReplaceIn) -> s.AdminPostOut:
        return s.admin_post(await posts.replace(editor(principal), post_id, body.to_content(), body.revision))

    @router.delete("/posts/{post_id}", status_code=204, summary="Delete a post")
    async def delete_post(principal: Admin, post_id: uuid.UUID) -> Response:
        await posts.delete(editor(principal), post_id)
        return Response(status_code=204)

    @router.post("/posts/{post_id}/publish", summary="Publish (public at once)")
    async def publish_post(
        principal: Admin, post_id: uuid.UUID, body: s.PublishIn | None = None
    ) -> s.AdminPostOut:
        at = body.published_at if body else None
        return s.admin_post(await posts.publish(editor(principal), post_id, at))

    @router.post("/posts/{post_id}/unpublish", summary="Back to draft (hidden at once)")
    async def unpublish_post(principal: Admin, post_id: uuid.UUID) -> s.AdminPostOut:
        return s.admin_post(await posts.unpublish(editor(principal), post_id))

    @router.put(
        "/series/{term_id}/order",
        summary="Set the order of a series' posts in one language (positions 1..n, one transaction)",
    )
    async def order_series(
        principal: Admin, term_id: uuid.UUID, body: s.SeriesOrderIn
    ) -> list[s.AdminPostSummaryOut]:
        ordered = await posts.order_series(editor(principal), term_id, body.lang, body.post_ids)
        return [s.admin_summary(p) for p in ordered]

    @router.post("/previews", status_code=201, summary="Store a draft for the site to render (ADR 0018)")
    async def create_preview(principal: Admin, body: s.PreviewIn) -> s.PreviewOut:
        return preview_out(await previews.create(editor(principal), body.post_id, body.post.to_content()))

    @router.put("/previews/{preview_id}", summary="Replace a preview's draft and extend its life")
    async def replace_preview(principal: Admin, preview_id: PreviewId, body: s.PreviewIn) -> s.PreviewOut:
        return preview_out(
            await previews.replace(editor(principal), preview_id, body.post_id, body.post.to_content())
        )

    for path, service in (("topics", topics), ("series", series)):
        _term_routes(router, path, service)

    return router


def _term_routes(router: APIRouter, path: str, service: TermService[Any]) -> None:
    @router.get(f"/{path}", summary=f"All {path}", name=f"list_{path}")
    async def list_terms() -> list[s.TermOut]:
        return [s.term_out(t) for t in await service.list()]

    @router.post(f"/{path}", status_code=201, summary=f"Create ({path})", name=f"create_{path}")
    async def create_term(body: s.TermIn) -> s.TermOut:
        return s.term_out(await service.create(body.slug, body.to_domain()))

    @router.get(f"/{path}/{{term_id}}", summary=f"One ({path})", name=f"get_{path}")
    async def get_term(term_id: uuid.UUID) -> s.TermOut:
        return s.term_out(await service.get(term_id))

    @router.put(f"/{path}/{{term_id}}", summary=f"Replace ({path})", name=f"replace_{path}")
    async def replace_term(term_id: uuid.UUID, body: s.TermIn) -> s.TermOut:
        return s.term_out(await service.update(term_id, body.slug, body.to_domain()))

    @router.delete(
        f"/{path}/{{term_id}}", status_code=204, summary=f"Delete ({path}) if unused", name=f"delete_{path}"
    )
    async def delete_term(term_id: uuid.UUID) -> Response:
        await service.delete(term_id)
        return Response(status_code=204)


def _field_errors(exc: InvalidPostError) -> list[dict[str, str]]:
    return [{"field": p.field, "code": p.code, "message": p.message} for p in exc.problems]


def to_problem(exc: Exception) -> Problem:
    """Maps this module's errors to problem responses with stable types."""
    match exc:
        case InvalidPostError():
            return Problem(422, "invalid-post", "The post is not valid", errors=_field_errors(exc))
        case PublishBlockedError():
            return Problem(
                422,
                "publish-blocked",
                "Fix the checklist errors first",
                checks=[s.check_out(c).model_dump(mode="json") for c in exc.checks],
            )
        case RevisionConflictError():
            return Problem(
                409,
                "revision-conflict",
                "The post changed since you loaded it",
                detail="Reload the post, reapply your change, and save again.",
                current_revision=exc.actual,
            )
        case IllegalTransitionError():
            return Problem(
                409, "illegal-transition", "Not possible in the post's current state", detail=str(exc)
            )
        case PostRuleViolationError():
            return Problem(422, exc.code, "The request breaks a publishing rule", detail=str(exc))
        case NotFoundError():
            return Problem(404, f"{exc.what}-not-found", f"No such {exc.what}")
        case ConflictError():
            return Problem(409, exc.code, "Already taken", detail=str(exc))
        case UnknownReferenceError():
            return Problem(422, exc.code, "Unknown reference", detail=str(exc))
        case InUseError():
            return Problem(409, "in-use", "Still used by posts", detail="Move or delete those posts first.")
        case NotAllowedError():
            return Problem(403, "not-allowed", "You may not change this post")
        case SeriesOrderMismatchError():
            return Problem(
                422,
                "series-order-mismatch",
                "The order doesn't match the series",
                detail="List each post of the series in this language exactly once. Reload and try again.",
            )
    raise exc


HANDLED_ERRORS: tuple[type[Exception], ...] = (
    SeriesOrderMismatchError,
    InvalidPostError,
    PublishBlockedError,
    RevisionConflictError,
    IllegalTransitionError,
    PostRuleViolationError,
    NotFoundError,
    ConflictError,
    UnknownReferenceError,
    InUseError,
    NotAllowedError,
)
