from alembic import command

from ask.platform.db import alembic_config


def test_migration_upgrades_and_downgrades(database_url: str) -> None:
    cfg = alembic_config(database_url)
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
