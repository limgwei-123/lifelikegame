"""Production runtime validates schema; only explicit --migrate changes it."""

import logging
from logging.config import dictConfig
import os
from pathlib import Path
import argparse
from zoneinfo import ZoneInfo

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool
import uvicorn

from app.core.config import get_settings
from app.core.logging import production_log_config


def migration_config() -> Config:
    # No logging ini: preserve safe production log handlers.
    config = Config()
    config.set_main_option('script_location', str(Path(__file__).resolve().parents[1] / 'alembic'))
    return config


def require_current_schema(database_url: str) -> None:
    expected = set(ScriptDirectory.from_config(migration_config()).get_heads())
    if len(expected) != 1:
        raise RuntimeError('Production image must have exactly one migration head')
    engine = create_engine(database_url, poolclass=NullPool, connect_args={'connect_timeout': 5})
    try:
        with engine.connect() as connection:
            # Connection timeout alone does not bound a version read blocked by
            # DDL/locks. These transaction-local limits never modify schema.
            connection.exec_driver_sql("SET LOCAL statement_timeout = '5s'")
            connection.exec_driver_sql("SET LOCAL lock_timeout = '3s'")
            # get_current_heads only reads; it does not create alembic_version.
            actual = set(MigrationContext.configure(connection).get_current_heads())
            if actual != expected:
                raise RuntimeError('Database schema differs from the approved image; run an explicit release')
    finally:
        engine.dispose()


def main(*, check_only: bool = False, migrate_only: bool = False) -> None:
    log_config = production_log_config()
    dictConfig(log_config)
    logger = logging.getLogger(__name__)
    try:
        if check_only and migrate_only:
            raise ValueError('Choose either config preflight or explicit migration')
        settings = get_settings()
        if settings.app_env != "production":
            raise ValueError("Production startup requires APP_ENV=production")
        port = int(os.environ.get("PORT", "8000"))
        if not 1 <= port <= 65535:
            raise ValueError("Invalid PORT")
        trusted = os.environ.get("FORWARDED_ALLOW_IPS", "127.0.0.1")
        if "*" in trusted:
            raise ValueError("Explicit trusted proxy addresses are required")
        ZoneInfo(settings.timezone)
        if check_only:
            return
        if migrate_only:
            command.upgrade(migration_config(), 'head')
        require_current_schema(settings.database_url)
        if migrate_only:
            logger.info('production_migration_complete')
            return
    except Exception:
        logger.exception("production_startup_failed")
        raise SystemExit(1) from None
    uvicorn.run(
        "app.main:app", host="0.0.0.0", port=port, workers=1, reload=False,
        proxy_headers=True, forwarded_allow_ips=trusted, access_log=False,
        log_config=log_config,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="Validate config without database access or startup")
    modes.add_argument("--migrate", action="store_true", help="Explicitly upgrade schema and exit without serving")
    options = parser.parse_args()
    main(check_only=options.check, migrate_only=options.migrate)
