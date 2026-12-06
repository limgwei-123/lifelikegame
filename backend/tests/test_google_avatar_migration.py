from alembic import command
import sqlalchemy as sa
from test_account_migration import account_database, rows


def test_avatar_migration_keeps_existing_credentials_and_app_data(account_database):
    engine, config, user_id = account_database
    previous = 'f2b4d7e9a165'
    command.upgrade(config, previous)
    with engine.begin() as connection:
        connection.execute(sa.text('INSERT INTO google_identities (user_id, subject) VALUES (:id, :sub)'),
                           {'id': user_id, 'sub': 'preserved-google-subject'})
    users, history = rows(engine, 'users'), rows(engine, 'task_completions')
    command.upgrade(config, 'head')
    assert rows(engine, 'google_identities')[0]['avatar_url'] is None
    with engine.begin() as connection:
        connection.execute(sa.text('UPDATE google_identities SET avatar_url=:photo'),
                           {'photo': 'https://lh3.googleusercontent.com/a/photo'})
    command.downgrade(config, previous)
    assert rows(engine, 'google_identities') == [{'user_id': user_id, 'subject': 'preserved-google-subject'}]
    assert rows(engine, 'users') == users and rows(engine, 'task_completions') == history
    command.upgrade(config, 'head')
    assert rows(engine, 'google_identities')[0]['avatar_url'] is None
