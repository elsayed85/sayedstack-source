"""Auth's deletion and export hooks (design §9.3)."""

import uuid

from ask.privacy.application.ports import MemberData, MemberExport, Transactions


class PrivacyService:
    def __init__(self, tx: Transactions, data: MemberData) -> None:
        self._tx = tx
        self._data = data

    async def delete_member(self, sub: uuid.UUID) -> None:
        async with self._tx.transaction():
            await self._data.erase(sub)

    async def export_member(self, sub: uuid.UUID) -> MemberExport:
        async with self._tx.transaction():
            return await self._data.export(sub)
