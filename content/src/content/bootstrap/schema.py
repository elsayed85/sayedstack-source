"""Imports every module's tables so `metadata` describes the whole database (migrations, drift test)."""

from content.media.adapters import tables as media_tables
from content.platform.db import metadata
from content.posts.adapters import tables as posts_tables

__all__ = ["media_tables", "metadata", "posts_tables"]
