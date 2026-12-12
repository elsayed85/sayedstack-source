from pathlib import Path

from content.bootstrap.container import _media_storage
from content.media.adapters.storage import LocalStorage, R2Storage
from tests.support.settings import make_settings


def test_r2_settings_build_the_r2_adapter() -> None:
    settings = make_settings(
        MEDIA_STORAGE="r2",
        R2_ENDPOINT="https://account.r2.cloudflarestorage.com",
        R2_BUCKET="media",
        R2_ACCESS_KEY_ID="test-id",
        R2_SECRET_ACCESS_KEY="test-secret",
    )
    assert isinstance(_media_storage(settings), R2Storage)


def test_local_settings_build_a_folder(tmp_path: Path) -> None:
    assert isinstance(_media_storage(make_settings(MEDIA_LOCAL_DIR=str(tmp_path))), LocalStorage)
