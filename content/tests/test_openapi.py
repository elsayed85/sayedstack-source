import json
from pathlib import Path

from content.bootstrap.app import openapi_document

SNAPSHOT = Path(__file__).parent.parent / "openapi.json"


def test_openapi_snapshot_is_current() -> None:
    """The checked-in contract the dashboard and site build against. Run `make openapi` after API changes."""
    assert json.loads(SNAPSHOT.read_text()) == openapi_document()
