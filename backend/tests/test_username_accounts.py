"""Account credentials and irreversible Google-only deletion at the real API/DB boundary."""
from uuid import uuid4

import pytest
from sqlalchemy import select, func, text

from app.main import app
from app.users.models import User
from app.auth.google_models import GoogleIdentity
from app.auth.google_dependencies import get_google_verifier
from app.auth.google_provider import GoogleAccount


@pytest.fixture(autouse=True)
def limiter(client):
    app.state.request_limiter.clear()
    yield
    app.state.request_limiter.clear()


@pytest.fixture
def google_account(client):
    class Verifier:
        account = GoogleAccount(uuid4().hex, f'{uuid4().hex}@example.com')

        def verify(self, token):
            assert token == 'verified-google-token'
            return self.account

    verifier = Verifier()
    app.dependency_overrides[get_google_verifier] = lambda: verifier
    response = client.post('/auth/google', json={'id_token': 'verified-google-token'})
    assert response.status_code == 200, response.text
    headers = {'Authorization': 'Bearer ' + response.json()['access_token']}
    return verifier, headers, client.get('/users/me', headers=headers).json()


def signup(client, username=None):
    value = {'username': username or ('u_' + uuid4().hex[:20]),
             'email': f'{uuid4().hex}@example.com', 'password': 'original-password'}
    return value, client.post('/auth/signup', json=value)


def test_signup_requires_username_and_keeps_nickname_separate(client):
    assert client.post('/auth/signup', json={'email': f'{uuid4().hex}@example.com', 'password': 'original-password'}).status_code == 422
    value, response = signup(client, 'Player_' + uuid4().hex[:12])
    assert response.status_code == 201, response.text
    assert response.json()['username'] == value['username'].lower()
    assert response.json()['display_name'] is None


@pytest.mark.parametrize('username', ['ab', 'a' * 31, 'hello world', '中文名字', 'player@example.com', '', 'a-b'])
def test_signup_rejects_invalid_username(client, username):
    response = client.post('/auth/signup', json={'username': username, 'email': f'{uuid4().hex}@example.com', 'password': 'original-password'})
    assert response.status_code == 422


def test_username_unique_case_insensitive_and_both_identifiers_login(client):
    value, first = signup(client, 'Player_' + uuid4().hex[:12])
    assert first.status_code == 201
    _, duplicate = signup(client, value['username'].upper())
    assert duplicate.status_code == 409
    for identifier in (value['username'].upper(), value['email'].upper()):
        result = client.post('/auth/login', json={'email': identifier, 'password': value['password']})
        assert result.status_code == 200, result.text
        assert client.get('/users/me', headers={'Authorization': 'Bearer ' + result.json()['access_token']}).json()['id'] == first.json()['id']


def test_legacy_password_account_without_username_can_still_login(client, db):
    from app.auth.security import hash_password
    user = User(email=f'{uuid4().hex}@example.com', password_hash=hash_password('legacy-password'))
    db.add(user)
    db.commit()
    response = client.post('/auth/login', json={'email': user.email, 'password': 'legacy-password'})
    assert response.status_code == 200


def test_initial_credentials_preserve_data_and_link_and_revoke_old_token(client, db, google_account):
    _, headers, me = google_account
    user = db.get(User, me['id'])
    user.current_value, user.display_name = 17, 'Keep nickname'
    db.commit()
    username = 'new_' + uuid4().hex[:15]
    result = client.post('/auth/set-password', headers=headers, json={'username': username, 'new_password': 'new-password-123'})
    assert result.status_code == 204, result.text
    assert client.get('/users/me', headers=headers).status_code == 401
    login = client.post('/auth/login', json={'email': username.upper(), 'password': 'new-password-123'})
    new_headers = {'Authorization': 'Bearer ' + login.json()['access_token']}
    after = client.get('/users/me', headers=new_headers).json()
    assert (after['id'], after['display_name'], after['current_value']) == (me['id'], 'Keep nickname', 17)
    assert client.get('/auth/methods', headers=new_headers).json()['google_linked'] is True
    assert client.delete('/auth/google/link', headers=new_headers).status_code == 204
    assert client.get('/users/me', headers=new_headers).status_code == 200


def test_initial_credentials_cannot_replace_existing_password(client):
    value, response = signup(client)
    token = client.post('/auth/login', json={'email': value['email'], 'password': value['password']}).json()['access_token']
    result = client.post('/auth/set-password', headers={'Authorization': 'Bearer ' + token},
                         json={'username': 'replace_' + uuid4().hex[:12], 'new_password': 'attacker-password'})
    assert result.status_code == 409
    assert client.post('/auth/login', json={'email': value['email'], 'password': value['password']}).status_code == 200


def test_duplicate_username_rolls_back_initial_credentials(client, db, google_account):
    _, headers, me = google_account
    value, response = signup(client)
    assert response.status_code == 201
    result = client.post('/auth/set-password', headers=headers, json={'username': value['username'], 'new_password': 'new-password-123'})
    assert result.status_code == 409
    db.expire_all()
    assert db.get(User, me['id']).password_hash is None
    assert client.get('/users/me', headers=headers).status_code == 200


def test_google_only_delete_requires_matching_identity_and_preserves_account_on_failure(client, db, google_account):
    verifier, headers, me = google_account
    verifier.account = GoogleAccount(uuid4().hex, me['email'])
    result = client.post('/auth/google/delete-account', headers=headers, json={'id_token': 'verified-google-token'})
    assert result.status_code == 403
    assert db.get(User, me['id']) is not None
    assert client.get('/users/me', headers=headers).status_code == 200


def test_google_only_delete_removes_owned_data_and_other_accounts_survive(client, db, google_account):
    _, headers, me = google_account
    other, created = signup(client)
    assert created.status_code == 201
    goal = client.post('/goals', headers=headers, json={'title': 'Delete me', 'start_date': '2026-12-07'})
    reward = client.post('/rewards', headers=headers, json={'title': 'Delete reward', 'cost_points': 0})
    assert goal.status_code == 201, goal.text
    assert reward.status_code == 201, reward.text
    scheme = client.post('/scoring_schemes', headers=headers, json={'title': 'Delete score', 'levels_json': {'done': 3}})
    assert scheme.status_code == 201, scheme.text
    workflow = client.post(f"/workflows/goals/{goal.json()['id']}/tasks", headers=headers, json={
        'task': {'title': 'Delete task', 'scoring_scheme_id': scheme.json()['id']},
        'schedule': {'schedule_type': 'once', 'schedule_value_json': {}, 'start_date': '2026-12-07'},
    })
    assert workflow.status_code == 201, workflow.text
    instance_id = workflow.json()['task_instance']['id']
    completed = client.post(f'/task_instances/{instance_id}/complete', headers=headers, json={'completion_level': 'done'})
    assert completed.status_code == 200, completed.text
    redeemed = client.post(f"/workflows/rewards/{reward.json()['id']}/redeem", headers=headers)
    assert redeemed.status_code == 200, redeemed.text
    result = client.post('/auth/google/delete-account', headers=headers, json={'id_token': 'verified-google-token'})
    assert result.status_code == 204, result.text
    db.expire_all()
    assert db.get(User, me['id']) is None
    assert db.scalar(select(func.count()).select_from(GoogleIdentity).where(GoogleIdentity.user_id == me['id'])) == 0
    from app.db import Base
    for table in Base.metadata.sorted_tables:
        if 'user_id' in table.c:
            assert db.scalar(select(func.count()).select_from(table).where(table.c.user_id == me['id'])) == 0, table.name
    assert db.get(User, created.json()['id']) is not None
    assert client.get('/users/me', headers=headers).status_code == 401


def test_password_account_cannot_use_destructive_google_only_endpoint(client, db, google_account):
    _, headers, me = google_account
    username = 'safe_' + uuid4().hex[:15]
    assert client.post('/auth/set-password', headers=headers, json={'username': username, 'new_password': 'new-password-123'}).status_code == 204
    login = client.post('/auth/login', json={'email': username, 'password': 'new-password-123'})
    current = {'Authorization': 'Bearer ' + login.json()['access_token']}
    result = client.post('/auth/google/delete-account', headers=current, json={'id_token': 'verified-google-token'})
    assert result.status_code == 409
    assert client.get('/users/me', headers=current).status_code == 200


def test_failed_delete_rolls_back_owned_rows(client, db, google_account, monkeypatch):
    from app.users.repository import UserRepository
    from app.errors.exception import ConflictError
    _, headers, me = google_account
    assert client.post('/goals', headers=headers, json={'title': 'Keep me', 'start_date': '2026-12-07'}).status_code == 201
    original = UserRepository.delete_account

    def delete_then_fail(repository, user):
        original(repository, user)
        raise ConflictError('Force rollback after deletion')

    monkeypatch.setattr(UserRepository, 'delete_account', delete_then_fail)
    result = client.post('/auth/google/delete-account', headers=headers, json={'id_token': 'verified-google-token'})
    assert result.status_code == 409
    db.expire_all()
    assert db.get(User, me['id']) is not None
    assert client.get('/users/me', headers=headers).status_code == 200
    from app.goals.models import Goal
    assert db.scalar(select(func.count()).select_from(Goal).where(Goal.user_id == me['id'])) == 1


def test_initial_setup_and_delete_require_authentication(client):
    assert client.post('/auth/set-password', json={'username': 'any_player', 'new_password': 'new-password'}).status_code in (401, 403)
    assert client.post('/auth/google/delete-account', json={'id_token': 'x'}).status_code in (401, 403)


def test_credential_and_deletion_validation_never_echo_secrets(client, google_account):
    _, headers, _ = google_account
    for path, body in (
        ('/auth/set-password', {'username': 'valid_user', 'new_password': 'sensitive-password', 'extra': 'x'}),
        ('/auth/google/delete-account', {'id_token': 'sensitive-google-token', 'extra': 'x'}),
        ('/auth/signup', {'email': 'bad', 'password': 'sensitive-password', 'username': 'x'}),
    ):
        result = client.post(path, headers=headers, json=body)
        assert result.status_code == 422
        assert 'sensitive-password' not in result.text and 'sensitive-google-token' not in result.text


def test_concurrent_username_registration_has_one_winner(db):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from sqlalchemy.orm import Session
    from app.auth.service import AuthService
    from app.users.service import UserService
    from app.users.repository import UserRepository
    from app.errors.exception import ConflictError
    barrier, username = Barrier(2), 'race_' + uuid4().hex[:15]
    engine = db.get_bind()

    def register(index):
        with Session(engine) as session:
            barrier.wait(timeout=10)
            try:
                with session.begin():
                    AuthService(UserService(UserRepository(session))).signup_user(
                        email=f'{uuid4().hex}@example.com', password='new-password-123', username=username.upper() if index else username)
                return 'created'
            except ConflictError:
                return 'conflict'

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(register, range(2)))
    assert sorted(results) == ['conflict', 'created']
    assert db.scalar(select(func.count()).select_from(User).where(User.username == username)) == 1


def test_concurrent_initial_setup_cannot_overwrite_password(db, google_account):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from sqlalchemy.orm import Session
    from app.auth.service import AuthService
    from app.users.service import UserService
    from app.users.repository import UserRepository
    from app.errors.exception import AuthenticationError
    _, _, me = google_account
    barrier, engine = Barrier(2), db.get_bind()

    def setup(index):
        with Session(engine) as session:
            barrier.wait(timeout=10)
            try:
                with session.begin():
                    AuthService(UserService(UserRepository(session))).set_password(
                        me['id'], 0, 'race_' + uuid4().hex[:15], 'password-' + str(index))
                return 'created'
            except AuthenticationError:
                return 'revoked'

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(setup, range(2)))
    assert sorted(results) == ['created', 'revoked']


def test_deletion_of_busy_account_rolls_back_and_can_retry_after_completion(client, db, google_account, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event
    from uuid import UUID
    from sqlalchemy.orm import Session
    from app.tasks.repository import TaskRepository
    from app.task_instances.commands import CompleteTaskInstanceCommand
    from app.task_instances.dependencies import build_complete_task_instance_mediator
    from app.auth.google_dependencies import build_google_service
    from app.core.unit_of_work import build_unit_of_work
    from app.errors.exception import ConflictError
    verifier, headers, me = google_account
    workflow = client.post('/workflows/tasks', headers=headers, json={
        'goal_id': None, 'task': {'title': 'Complete then delete'},
        'schedule': {'schedule_type': 'once', 'schedule_value_json': {}, 'start_date': '2026-12-07'},
    })
    assert workflow.status_code == 201, workflow.text
    instance_id = workflow.json()['task_instance']['id']
    held, release = Event(), Event()
    original = TaskRepository.get_by_id_and_user_id_for_update
    engine = db.get_bind()

    def pause_completion(repository, task_id, user_id):
        task = original(repository, task_id, user_id)
        held.set()
        assert release.wait(timeout=10)
        return task

    monkeypatch.setattr(TaskRepository, 'get_by_id_and_user_id_for_update', pause_completion)

    def complete():
        with Session(engine) as session:
            session.execute(text("SET LOCAL lock_timeout = '3s'"))
            return build_complete_task_instance_mediator(session).send(CompleteTaskInstanceCommand(
                user_id=UUID(me['id']), task_instance_id=instance_id))

    def delete_account():
        with Session(engine) as session:
            session.execute(text("SET LOCAL lock_timeout = '5s'"))
            with build_unit_of_work(session).begin():
                build_google_service(session, verifier).delete_passwordless_account(me['id'], 0, 'verified-google-token')

    with ThreadPoolExecutor(max_workers=2) as pool:
        completing = pool.submit(complete)
        assert held.wait(timeout=10)
        removing = pool.submit(delete_account)
        try:
            with pytest.raises(ConflictError, match='Account is busy'):
                removing.result(timeout=3)
        finally:
            release.set()
        assert completing.result(timeout=10) is not None
    assert client.get('/users/me', headers=headers).status_code == 200
    delete_account()
    db.expire_all()
    assert db.get(User, me['id']) is None


def test_busy_user_prelock_releases_previously_acquired_task_locks(client, db, google_account):
    from sqlalchemy.orm import Session
    from app.tasks.models import Task
    _, headers, me = google_account
    workflow = client.post('/workflows/tasks', headers=headers, json={
        'goal_id': None, 'task': {'title': 'Keep task on busy delete'},
        'schedule': {'schedule_type': 'once', 'schedule_value_json': {}, 'start_date': '2026-12-07'},
    })
    assert workflow.status_code == 201
    task_id, engine = workflow.json()['task']['id'], db.get_bind()
    with Session(engine) as creating:
        # A concurrent child insertion retains this same FK lock on User.
        creating.execute(select(User.id).where(User.id == me['id']).with_for_update(read=True, key_share=True)).all()
        result = client.post('/auth/google/delete-account', headers=headers, json={'id_token': 'verified-google-token'})
        assert result.status_code == 409 and result.json()['message'] == 'Account is busy; try deleting again'
        with Session(engine) as writer:
            assert writer.scalar(select(Task.id).where(Task.id == task_id).with_for_update(nowait=True)) == task_id
        assert client.get('/users/me', headers=headers).status_code == 200
    assert client.post('/auth/google/delete-account', headers=headers, json={'id_token': 'verified-google-token'}).status_code == 204
