"""What every module's routes share: the URL prefix, the admin scope and the paging parameters."""

from typing import Annotated

from fastapi import Depends, Query

from content.platform.pagination import DEFAULT_LIMIT, MAX_LIMIT, PageRequest, decode_cursor

PREFIX = "/content/v1"
ADMIN_SCOPE = "content:admin"


def page_request(
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = DEFAULT_LIMIT,
    cursor: Annotated[str | None, Query(description="`next_cursor` from the previous page")] = None,
) -> PageRequest:
    return PageRequest(limit=limit, after=decode_cursor(cursor) if cursor else None)


Paging = Annotated[PageRequest, Depends(page_request)]
