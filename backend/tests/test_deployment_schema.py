"""Real PostgreSQL checks: runtime must never initialize or upgrade schema."""
from pathlib import Path
from uuid import uuid4

from alembic.config import Config
from alembic.script import ScriptDirectory
import pytest
import sqlalchemy as sa
from time import monotonic

from app.deployment import require_current_schema


@pytest.fixture
def schema_database(db):
    parent = db.get_bind()
    assert 'test' in parent.url.database
    schema = 'runtime_schema_' + uuid4().hex
    with parent.begin() as connection:
        connection.execute(sa.schema.CreateSchema(schema))
    url = parent.url.set(query={**parent.url.query, 'options': f'-csearch_path={schema}'})
    engine = sa.create_engine(url)
    try:
        yield engine, url.render_as_string(hide_password=False)
    finally:
        engine.dispose()
        with parent.begin() as connection:
            connection.execute(sa.schema.DropSchema(schema, cascade=True))


def test_runtime_refuses_uninitialized_database_without_creating_any_tables(schema_database):
    engine, url = schema_database
    with pytest.raises(RuntimeError, match='schema differs'):
        require_current_schema(url)
    with engine.connect() as connection:
        assert sa.inspect(connection).get_table_names() == []


@pytest.mark.parametrize('revisions', [('head',), ('c3d8f5b0e721',), ('future_revision',),
                                    ('head', 'unexpected_branch'), ()])
def test_runtime_requires_exact_image_revision_and_never_changes_version(schema_database, revisions):
    engine, url = schema_database
    config = Config()
    config.set_main_option('script_location', str(Path(__file__).resolve().parents[1] / 'alembic'))
    head = ScriptDirectory.from_config(config).get_current_head()
    values = [head if value == 'head' else value for value in revisions]
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)'))
        for value in values:
            connection.execute(sa.text('INSERT INTO alembic_version VALUES (:revision)'), {'revision': value})
    if values == [head]:
        require_current_schema(url)
    else:
        with pytest.raises(RuntimeError, match='schema differs'):
            require_current_schema(url)
    with engine.connect() as connection:
        assert sorted(connection.execute(sa.text('SELECT version_num FROM alembic_version')).scalars()) == sorted(values)
        assert sa.inspect(connection).get_table_names() == ['alembic_version']


def test_schema_check_exits_on_blocked_version_table_instead_of_hanging(schema_database):
    engine, url = schema_database
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)'))
    with engine.begin() as locker:
        locker.execute(sa.text('LOCK TABLE alembic_version IN ACCESS EXCLUSIVE MODE'))
        started = monotonic()
        with pytest.raises(sa.exc.OperationalError) as caught:
            require_current_schema(url)
        assert caught.value.orig.pgcode in ('55P03', '57014')
        assert monotonic() - started < 10
