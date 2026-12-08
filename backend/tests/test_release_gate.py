"""The release path must reject CI for the wrong code, source or conclusion."""

import pytest
import json

from scripts.release import release, validate_ci_run


SHA = "a" * 40
REPOSITORY = "limgwei-123/lifelikegame"


def passed_run(**changes):
    return {"status": "completed", "conclusion": "success", "event": "push",
            "head_branch": "main", "head_sha": SHA, "path": ".github/workflows/ci.yml",
            "repository": {"full_name": REPOSITORY}, **changes}


@pytest.mark.parametrize("changes", [
    {"conclusion": "failure"}, {"conclusion": "cancelled"}, {"conclusion": "skipped"},
    {"status": "in_progress"}, {"event": "pull_request"}, {"head_branch": "dev"},
    {"head_sha": "b" * 40}, {"path": ".github/workflows/unrelated.yml"},
    {"repository": {"full_name": "untrusted/fork"}},
])
def test_release_rejects_unverified_run(changes):
    with pytest.raises(ValueError):
        validate_ci_run(passed_run(**changes), SHA, REPOSITORY)


def test_release_accepts_exact_successful_main_ci():
    validate_ci_run(passed_run(), SHA, REPOSITORY)


def test_missing_migration_consent_stops_before_any_command(monkeypatch, tmp_path):
    from scripts import release as module
    monkeypatch.setattr(module, "run", lambda *args, **kwargs: pytest.fail("No commands before explicit consent"))
    with pytest.raises(ValueError, match="apply-migrations"):
        release(123, tmp_path / "production.env")


def test_explicit_release_file_wins_over_stale_shell_values(monkeypatch, tmp_path):
    from scripts import release as module
    env_file = tmp_path / "production.env"
    env_file.write_text("DATABASE_URL=postgresql://production/db\nCUSTOM_OPTION=file-value\n", encoding="utf-8")
    monkeypatch.setenv("DATABASE_URL", "postgresql://unrelated-development-db/db")
    monkeypatch.setenv("CUSTOM_OPTION", "stale-shell-value")
    monkeypatch.setenv("BACKEND_IMAGE", "unverified:latest")
    environment = module.compose_environment("verified:sha", env_file)
    assert "DATABASE_URL" not in environment
    assert "CUSTOM_OPTION" not in environment
    assert environment["BACKEND_IMAGE"] == "verified:sha"


@pytest.fixture
def release_commands(monkeypatch, tmp_path):
    from scripts import release as module
    source = module.ROOT / 'docker-compose.production.yml'
    (tmp_path / 'docker-compose.production.yml').write_text(source.read_text(encoding='utf-8'), encoding='utf-8')
    env_file = tmp_path / '.env.production'
    env_file.write_text('POSTGRES_PASSWORD=fake-test-only\n', encoding='utf-8')
    monkeypatch.setattr(module, 'ROOT', tmp_path)
    calls = []

    def run(*args, **kwargs):
        calls.append(args)
        if args[:3] == ('git', 'rev-parse', 'HEAD'):
            return SHA
        if args[:2] == ('gh', 'api'):
            return json.dumps(passed_run())
        if args[:3] == ('docker', 'image', 'inspect'):
            return SHA
        return ''

    monkeypatch.setattr(module, 'run', run)
    return module, calls, env_file, run


def test_release_preflights_then_stops_api_migrates_once_and_starts_runtime(release_commands):
    module, calls, env_file, _ = release_commands
    module.release(123, env_file, apply_migrations=True)
    preflight = next(i for i, call in enumerate(calls) if '--check' in call)
    stop = next(i for i, call in enumerate(calls) if call[-2:] == ('stop', 'api'))
    db = next(i for i, call in enumerate(calls) if 'up' in call and call[-1] == 'db')
    migration = [i for i, call in enumerate(calls) if '--migrate' in call]
    start = next(i for i, call in enumerate(calls) if 'up' in call and call[-2:] == ('db', 'api'))
    assert len(migration) == 1
    assert preflight < stop < db < migration[0] < start
    assert '--rm' in calls[migration[0]] and '--no-deps' in calls[migration[0]]
    assert not (module.ROOT / '.lifelikegame-release.lock').exists()


@pytest.mark.parametrize('failure', ['--check', '--migrate'])
def test_failed_release_stage_never_starts_api(release_commands, monkeypatch, failure):
    module, calls, env_file, original = release_commands
    def run(*args, **kwargs):
        result = original(*args, **kwargs)
        if failure in args:
            raise RuntimeError('simulated stage failure')
        return result
    monkeypatch.setattr(module, 'run', run)
    with pytest.raises(RuntimeError, match='simulated stage failure'):
        module.release(123, env_file, apply_migrations=True)
    assert not any('up' in call and call[-1] == 'api' for call in calls)
    assert any(call[-2:] == ('stop', 'api') for call in calls) == (failure == '--migrate')
    assert not (module.ROOT / '.lifelikegame-release.lock').exists()
