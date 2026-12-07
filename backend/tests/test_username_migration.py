from pathlib import Path
from io import StringIO
from uuid import uuid4

import pytest
import sqlalchemy as sa
from alembic import command
from alembic.config import Config

from app.core.config import get_settings


@pytest.mark.parametrize('offline', [False, True])
def test_username_upgrade_preserves_accounts_and_enforces_unique_canonical_names(db, monkeypatch, offline):
    engine = db.get_bind()
    assert 'test' in engine.url.database
    schema = 'username_' + uuid4().hex
    with engine.begin() as connection:
        connection.execute(sa.schema.CreateSchema(schema))
    url = engine.url.set(query={**engine.url.query, 'options': f'-csearch_path={schema}'})
    isolated = sa.create_engine(url)
    config = Config()
    config.set_main_option('script_location', str(Path(__file__).resolve().parents[1] / 'alembic'))
    monkeypatch.setattr(get_settings(), 'database_url', url.render_as_string(hide_password=False))
    try:
        command.upgrade(config, 'a3c5e7f901b2')
        identifier = uuid4()
        with isolated.begin() as connection:
            connection.execute(sa.text("INSERT INTO users(id,email,password_hash,timezone,current_value,created_at) VALUES(:id,'legacy@example.com','preserved','UTC',42,NOW())"), {'id': identifier})
        command.upgrade(config, 'head')
        with isolated.begin() as connection:
            row = connection.execute(sa.text('SELECT username,password_hash,current_value FROM users WHERE id=:id'), {'id': identifier}).one()
            assert tuple(row) == (None, 'preserved', 42)
            connection.execute(sa.text("UPDATE users SET username='legacy_player' WHERE id=:id"), {'id': identifier})
        with pytest.raises(sa.exc.IntegrityError) as collision:
            with isolated.begin() as connection:
                connection.execute(sa.text("INSERT INTO users(id,email,username,password_hash,timezone,created_at) VALUES(:id,'other@example.com','legacy_player','hash','UTC',NOW())"), {'id': uuid4()})
        assert collision.value.orig.pgcode == '23505'
        with pytest.raises(sa.exc.IntegrityError):
            with isolated.begin() as connection:
                connection.execute(sa.text("UPDATE users SET username='MixedCase' WHERE id=:id"), {'id': identifier})
        if offline:
            config.output_buffer = StringIO()
            command.downgrade(config, 'b4d6f8a012c3:a3c5e7f901b2', sql=True)
            with pytest.raises(sa.exc.DBAPIError, match='Cannot remove usernames'):
                with isolated.begin() as connection:
                    connection.exec_driver_sql(config.output_buffer.getvalue())
        else:
            with pytest.raises(RuntimeError, match='Cannot remove usernames'):
                command.downgrade(config, 'a3c5e7f901b2')
        with isolated.connect() as connection:
            assert connection.scalar(sa.text('SELECT version_num FROM alembic_version')) == 'b4d6f8a012c3'
    finally:
        isolated.dispose()
        with engine.begin() as connection:
            connection.execute(sa.schema.DropSchema(schema, cascade=True))
