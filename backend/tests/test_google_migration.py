from io import StringIO

from alembic import command
import pytest
import sqlalchemy as sa

from test_account_migration import account_database, rows

PREVIOUS = 'e1a3c6d8f054'
REVISION = 'a3c5e7f901b2'


def test_google_migration_preserves_accounts_and_history(account_database):
    engine, config, user_id = account_database
    command.upgrade(config, PREVIOUS)
    before, history = rows(engine, 'users'), rows(engine, 'task_completions')
    command.upgrade(config, REVISION)
    assert rows(engine, 'users') == before
    assert rows(engine, 'task_completions') == history
    assert rows(engine, 'google_identities') == []
    with engine.connect() as connection:
        columns = {c['name']: c for c in sa.inspect(connection).get_columns('users')}
        assert columns['password_hash']['nullable']
    command.downgrade(config, PREVIOUS)
    assert rows(engine, 'users') == before and rows(engine, 'task_completions') == history


@pytest.mark.parametrize('offline', [False, True])
@pytest.mark.parametrize('kind', ['passwordless', 'identity'])
def test_google_downgrade_refuses_credential_loss(account_database, offline, kind):
    engine, config, user_id = account_database
    command.upgrade(config, REVISION)
    with engine.begin() as connection:
        if kind == 'passwordless':
            connection.execute(sa.text('UPDATE users SET password_hash=NULL'))
        else:
            connection.execute(sa.text('INSERT INTO google_identities (user_id, subject) VALUES (:user_id, :subject)'),
                               {'user_id': user_id, 'subject': 'stable-google-sub'})
    before = rows(engine, 'users'), rows(engine, 'google_identities')
    if offline:
        config.output_buffer = StringIO()
        command.downgrade(config, f'{REVISION}:{PREVIOUS}', sql=True)
        with pytest.raises(sa.exc.DBAPIError, match='Google'):
            with engine.begin() as connection:
                connection.exec_driver_sql(config.output_buffer.getvalue())
    else:
        with pytest.raises(RuntimeError, match='Google'):
            command.downgrade(config, PREVIOUS)
    assert (rows(engine, 'users'), rows(engine, 'google_identities')) == before
    with engine.connect() as connection:
        assert connection.scalar(sa.text('SELECT version_num FROM alembic_version')) == REVISION
