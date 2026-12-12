"""Adapters from one module's services to another module's ports. Modules never import each other."""

from content.media.application.service import MediaService
from content.posts.domain.seo import ImageInfo


class MediaImageInfo:
    """Posts' `ImageInfoLookup`, answered by the media module: the real size of an uploaded image."""

    def __init__(self, media: MediaService) -> None:
        self._media = media

    async def find(self, url: str) -> ImageInfo | None:
        found = await self._media.find_by_url(url)
        if found is None:
            return None
        return ImageInfo(width=found.width, height=found.height, content_type=found.content_type)
