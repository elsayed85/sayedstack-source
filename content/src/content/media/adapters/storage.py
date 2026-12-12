"""Where uploaded bytes live: Cloudflare R2 in production, a folder in development."""

import asyncio
import os
import tempfile
from pathlib import Path
from typing import Any, Protocol

CACHE_CONTROL = "public, max-age=31536000, immutable"  # keys are content addresses: never change


class S3Client(Protocol):
    def put_object(self, **kwargs: Any) -> Any: ...


class R2Storage:
    def __init__(self, client: S3Client, bucket: str) -> None:
        self._client = client
        self._bucket = bucket

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        await asyncio.to_thread(
            self._client.put_object,
            Bucket=self._bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
            CacheControl=CACHE_CONTROL,
        )


def r2_client(endpoint: str, access_key_id: str, secret_access_key: str) -> S3Client:
    import boto3  # noqa: PLC0415 (heavy import, only when R2 is configured)
    from botocore.config import Config  # noqa: PLC0415

    client: S3Client = boto3.client(  # type: ignore[assignment]  # stubs' typed kwargs vs the narrow port
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=access_key_id,
        aws_secret_access_key=secret_access_key,
        region_name="auto",
        config=Config(
            signature_version="s3v4",
            connect_timeout=5,
            read_timeout=30,
            retries={"max_attempts": 3, "mode": "standard"},
        ),
    )
    return client


class LocalStorage:
    def __init__(self, root: Path) -> None:
        self._root = root

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        await asyncio.to_thread(self._write, key, data)

    def _write(self, key: str, data: bytes) -> None:
        target = (self._root / key).resolve()
        if not target.is_relative_to(self._root.resolve()):
            raise ValueError("key escapes the media folder")
        target.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=target.parent)
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        Path(tmp).replace(target)
