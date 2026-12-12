"""Use cases for topics and series."""

import uuid
from collections.abc import Callable

from content.platform.clock import Clock
from content.posts.application.errors import NotFoundError
from content.posts.application.ports import TermRepository, Transactions
from content.posts.domain.kinds import Lang
from content.posts.domain.taxonomy import Term, Translation


class TermService[T: Term]:
    def __init__(
        self,
        *,
        kind: type[T],
        name: str,
        tx: Transactions,
        terms: TermRepository[T],
        clock: Clock,
        new_id: Callable[[], uuid.UUID] = uuid.uuid7,
    ) -> None:
        self._kind = kind
        self._name = name
        self._tx = tx
        self._terms = terms
        self._clock = clock
        self._new_id = new_id

    async def list(self) -> list[T]:
        async with self._tx.transaction():
            return await self._terms.list()

    async def get(self, term_id: uuid.UUID) -> T:
        async with self._tx.transaction():
            term = await self._terms.get(term_id)
        if term is None:
            raise NotFoundError(self._name)
        return term

    async def create(self, slug: str, translations: dict[Lang, Translation]) -> T:
        async with self._tx.transaction():
            term = self._kind.create(
                id=self._new_id(), slug=slug, translations=translations, now=self._clock.now()
            )
            await self._terms.add(term)
            return term

    async def update(self, term_id: uuid.UUID, slug: str, translations: dict[Lang, Translation]) -> T:
        async with self._tx.transaction():
            term = await self._terms.get(term_id, for_update=True)  # concurrent edits apply one after another
            if term is None:
                raise NotFoundError(self._name)
            revised = term.revise(slug=slug, translations=translations, now=self._clock.now())
            await self._terms.update(revised)
            return revised

    async def delete(self, term_id: uuid.UUID) -> None:
        async with self._tx.transaction():
            if await self._terms.get(term_id) is None:
                raise NotFoundError(self._name)
            await self._terms.delete(term_id)
