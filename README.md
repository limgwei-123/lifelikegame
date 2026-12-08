# Lifelikegame

Lifelikegame is a gamified personal goal management platform. It helps users break long-term goals into tasks, schedules, and daily task instances. Users earn points by completing tasks and can redeem those points for rewards. The project also includes an AI Planner that turns natural language goal descriptions into structured goal and task plans.

## Core Features

- User signup, login, and JWT-based authentication
- Goal creation, listing, updating, and deletion
- Task creation under specific goals
- Daily and weekly task scheduling
- Automatic daily task instance generation
- Task completion with scoring levels
- Point ledger and current point balance
- Reward creation and point-based reward redemption
- AI Planner for generating goal and task plans from chat input
- Docker Compose setup for frontend, backend, and PostgreSQL
- Backend test coverage with Pytest

## Tech Stack

Frontend:

- React 18
- Vite
- Plain CSS
- Fetch API

Backend:

- Python 3.12
- FastAPI
- SQLAlchemy
- Alembic
- PostgreSQL
- Pydantic
- APScheduler

Authentication and AI:

- JWT
- python-jose
- passlib / bcrypt
- Google Gemini API through `google-genai`

Testing and DevOps:

- Pytest
- HTTPX
- Docker
- Docker Compose

## Project Structure

```text
lifelikegame/
├── backend/
│   ├── app/
│   │   ├── auth/                 # Signup, login, JWT authentication
│   │   ├── users/                # User profile data
│   │   ├── goals/                # Goal module
│   │   ├── tasks/                # Task module
│   │   ├── task_schedules/       # Task schedule module
│   │   ├── task_instances/       # Daily task instances
│   │   ├── scoring_schemes/      # Scoring schemes
│   │   ├── point_ledgers/        # Point ledger records
│   │   ├── rewards/              # Rewards
│   │   ├── redemptions/          # Reward redemption records
│   │   ├── workflows/            # Cross-module business workflows
│   │   ├── ai_planner/           # AI plan generation
│   │   ├── scheduler.py          # Scheduled task instance generation
│   │   ├── db.py                 # Database connection
│   │   └── main.py               # FastAPI entry point
│   ├── alembic/                  # Database migrations
│   ├── tests/                    # Backend tests
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/                  # Frontend API client
│   │   ├── components/           # Shared UI components
│   │   ├── pages/                # Application pages
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── Dockerfile
│   └── package.json
├── docker-compose.yml
├── README.md
└── readme_ai.md
```

## Environment Variables

The project expects a `.env` file in the repository root. The existing `.env .example` file can be used as a reference.

```env
POSTGRES_USER=lifelikegame
POSTGRES_PASSWORD=your_password
POSTGRES_DB=lifelikegame
DATABASE_URL=postgresql://lifelikegame:your_password@db:5432/lifelikegame

TEST_DATABASE_URL=postgresql://lifelikegame:your_password@localhost:5433/lifelikegame_test

TIMEZONE=Asia/Kuala_Lumpur

JWT_SECRET=your_jwt_secret
JWT_ALG=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60

AI_API_KEY=your_gemini_api_key
AI_MODEL=gemini-2.0-flash

LOGIN_REQUESTS_PER_MINUTE=10
SIGNUP_REQUESTS_PER_HOUR=10
AI_REQUESTS_PER_MINUTE=3
AI_DAILY_REQUEST_LIMIT=10
```

The positive integer request limits apply per IP for login/signup and per
authenticated user for AI generation. Successful and failed attempts count
toward a fixed window starting with its first attempt. A rejected request returns `429`, code
`REQUEST_RATE_LIMITED`, and a `Retry-After` header in seconds. Rejected AI
bursts do not call the provider or consume the database-backed daily quota.

Short windows use one API process's memory and reset on restart; do not run
multiple API workers/replicas with this limiter. Expired counters are reclaimed,
and at 1024 active endpoint/identity counters, new identities are temporarily
rejected without evicting existing counters. IPs come from the ASGI client;
configure only trusted proxy addresses at the server before public deployment,
and keep direct access to the backend restricted behind that proxy. Clients
sharing a public IP share login/signup limits.

The frontend API base URL can be configured with `VITE_API_BASE_URL`. If it is not set, the frontend defaults to `http://localhost:8000`.

```env
VITE_API_BASE_URL=http://localhost:8000
```

## Run With Docker

From the repository root:

```bash
docker compose up --build
```

Service URLs:

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8000`
- PostgreSQL host port: `5433`

When the backend starts, APScheduler is also started. It generates task instances every day at `00:00` based on the configured `TIMEZONE`.

## Database Migrations

The default Compose file is for local development and overrides the image's
production startup command. Apply development migrations explicitly with
`docker compose exec api alembic upgrade head` when you choose to upgrade that
database. Production uses the separate procedure below.

Run Alembic migrations from the backend directory:

```bash
cd backend
alembic upgrade head
```

Alembic reads `DATABASE_URL` from the root `.env` file.

## Production Deployment (Single Host)

Use `docker-compose.production.yml` by itself, not merged with the development
file. It runs one API container/worker with one scheduler, uses a separate
production database volume, publishes no database port, and binds the API to
`127.0.0.1:8000`. There is no reload or source-code mount. The image runs as a
non-root user and excludes tests, scripts, local secrets and virtualenv files.
The current lock still includes test libraries; test source files are excluded.

Before exposing the service, configure an HTTPS reverse proxy on the host and
forward to `127.0.0.1:8000`. Set `FORWARDED_ALLOW_IPS` to the actual proxy source
address observed by the API container, which may be a Docker gateway rather
than `127.0.0.1`. Restrict direct access, replace forwarded headers at that
trusted proxy, and never trust `*`. TLS, DNS, firewall and hosting configuration
are external prerequisites, not configured by this repository. Keep one API
worker/replica and stop the old API before starting a new version; do not use
rolling overlap. Revisit scheduler and rate-limit design before scaling.

The supported release path is a successful `main` push of the **exact commit**:
CI tests first, then builds and smoke-tests the production image against a
disposable PostgreSQL container. Only then does it publish the downloadable
`backend-image-<commit SHA>` artifact (7-day retention, current image platform
is Linux/AMD64). Failed CI produces no releasable artifact. This gate protects
the release helper; repository administrators can still bypass branch rules or
run Docker manually. Require the CI checks in repository settings to also block
merges; those account settings must be configured separately.

On the server, install Python 3, Docker Compose and GitHub CLI (`gh`), authenticate
`gh` with repository/Actions read access, and check out the same commit with a
clean worktree. Copy `.env.production.example` to ignored `.env.production` and
fill it in. Generate separate random database/JWT secrets, for example with
`python -c "import secrets; print(secrets.token_hex(32))"`. Keep the DB password
in `POSTGRES_PASSWORD` and `DATABASE_URL` identical; URL-encode it if it contains
reserved URL characters. Production requires at least 32 characters for
`JWT_SECRET` and a single HTTPS `FRONTEND_URL`. Only that browser origin is
allowed by CORS. AI calls additionally require valid `AI_API_KEY` and `AI_MODEL`.

Email password recovery uses a six-digit code entered inside the app. Configure
`SMTP_HOST`, `SMTP_FROM`, and the provider's `SMTP_USERNAME`/`SMTP_PASSWORD` on
the backend. Use `SMTP_SECURITY=starttls` with port 587, or `ssl` with the
provider's TLS port (commonly 465). Production SMTP requires TLS. Credentials
must never be bundled into the app or committed. Missing SMTP configuration
returns the same unavailable response for every email address.

The login page has a **Forgot password?** entry. Enter the registered email,
check the inbox and spam folder, then enter the code on its own screen. Only
after successful server verification does the app show the new-password screen. No web reset page, domain or deep link is required. `PASSWORD_RESET_URL`
is obsolete and ignored. Codes expire after 10 minutes, allow at most five
incorrect attempts, and can be used once. Verification issues an account-bound,
one-use reset authorization valid for five minutes, kept only in app memory.
Resending or changing the password revokes that authorization. A resend after 60 seconds replaces
the previous code. Cooldown and failed attempts are enforced in the database,
including across worker restarts and simultaneous requests. Requesting a code
does not end sessions; successfully resetting a password revokes them all.

Requests are additionally limited to 10 per IP per hour, with a silent
per-address minute limit; reset attempts are limited to 10 per IP per minute.
These IP limits follow the existing single-process limiter, so additional
workers would need shared IP rate-limit storage. SMTP sends only after commit.
Delivery failures are logged without addresses, codes or credentials; there is
no retry queue. Users can resend after the cooldown. Never enable SMTP protocol
debugging in production. Upgrade through the new migration to invalidate old
web links and add the persistent failed-attempt counter.

Google sign-in uses the existing backend accounts and access tokens. Configure
`GOOGLE_WEB_CLIENT_ID` with the OAuth **Web application** client ID used as the
Android server client ID. The Android OAuth client ID and SHA-1 configure the
native app in Google Cloud; they are not the backend token audience. The ID is
public configuration, and no Google client secret, SMTP password or service
account key is needed for this flow. Missing configuration disables only Google
sign-in with `GOOGLE_AUTH_NOT_CONFIGURED` (503).

`POST /auth/google` accepts `{ "id_token": "..." }`, verifies it using Google's
SDK, and returns the usual app access token. Only a verified email and valid
Google issuer, signature, audience, lifetime and subject are accepted. Tokens
are never saved. Signing certificates are fetched over verified HTTPS with a
bounded timeout; this small-tool implementation fetches per login rather than
adding a separate cache service. Use HTTPS for the API in production.

New Google users have no password. Repeated logins use the stored Google
subject and never overwrite local email/profile data. Existing emails (including
case variants and deleted accounts) are reserved by both signup paths: sign in to the original
password account and explicitly call `POST /auth/google/link` with a bearer app
session and `{ "id_token": "..." }`. No repeat password is required. The Google email
must match. Binding another user's Google identity or replacing an existing
binding is rejected. There is no automatic merge. `DELETE /auth/google/link`
unlinks the authenticated account idempotently, but refuses to remove the only
login method. A Google-only account can create a username and password while
signed in using `POST /auth/set-password` with `{ "username": "player_name", "new_password": "..." }`.
Unlink retains existing app sessions and all user data. Ordinary and Google signup
share the same per-email transaction lock and case-insensitive reservation
check. Existing case-variant accounts are preserved, never automatically merged.

`GET /auth/methods` requires a session and reports only `password_enabled` and
`google_linked`. A passwordless account's password login returns the usual 401;
change-password returns `PASSWORD_NOT_SET` (409). The existing email recovery
flow remains available to recover an existing password. Google-only users first
sign in with Google and create username/password credentials; email recovery
cannot bypass that setup. Initial credential setup revokes old sessions,
preserving the Google binding and app data; it cannot replace an existing password.
Google login shares the password-login IP limit; binding
is limited to five attempts per signed-in user per minute.

The Google identity migration preserves existing hashes, balances and progress.
Downgrade refuses while any Google identity or passwordless account remains.
The Android app includes Google sign-in and direct account linking from
the Google control on the right of the Me profile card. An unlinked icon opens
the native account chooser immediately, without an intermediate binding sheet.
Linked accounts show
their Google photo; tapping it opens unlink confirmation directly. Only a safe
Google HTTPS picture from verified identity claims is stored, separately from
the app avatar. Older links show the Google icon until their next Google login.
Migration `a3c5e7f901b2` adds this nullable cosmetic metadata without changing
credentials or progress. Browser preview retains password login without loading
native SDKs; the native account chooser requires the Android app.

Google-only users enter the app without mandatory credentials. Tapping their Google
photo offers creating login credentials or **permanently deleting their account**.
Deletion requires explicit confirmation and a freshly supplied matching verified
Google ID token at `POST /auth/google/delete-account`. The endpoint rejects
password accounts, removes the user and all owned records in one transaction,
and makes old app tokens unusable. Ordinary unlink never deletes account data.
Successful setup/deletion clears only the captured current app session.

Email signup requires `username`, `email`, and `password`. Usernames are normalized
to lowercase and contain 3–30 ASCII letters, digits or underscores; they are
unique independently of the optional display nickname. The existing login JSON
field `email` accepts either username or email. Migration `b4d6f8a012c3` adds
nullable unique usernames without renaming or removing existing users. Existing
accounts without a username retain email login; Google-only accounts acquire
their username when creating credentials. Downgrade refuses to discard assigned
usernames. Older APKs must update before creating email accounts because signup
now requires a username. No database reset is needed for this migration.
See [Android setup and device acceptance](docs/GOOGLE_SIGN_IN_ANDROID.md).
JS exports and backend tests do not prove native compilation or a real Google
account login; a rebuilt APK and device acceptance remain required.

After separately approving migration of the production database, run:

```bash
python backend/scripts/release.py RUN_ID --env-file .env.production --apply-migrations
```

`RUN_ID` is the successful CI run's number shown in its GitHub URL, not a commit
SHA. The helper verifies its repository, workflow, branch, conclusion and commit,
downloads the CI artifact, verifies the image revision, and preflights configuration
while the old API is still running. It then stops the old API, waits for PostgreSQL,
runs a single migration container, and starts the replacement only after migration
succeeds. Migration failure leaves the API stopped for inspection; no automatic
migration retry, rollback or data repair occurs. The one-shot command uses
`docker compose run --rm`, which overrides the API service's restart policy. It holds
a local `.lifelikegame-release.lock` directory to prevent concurrent releases;
after a host/process crash, check no release is running before removing a stale
empty lock. It does not deploy automatically after a push and never rebuilds
from unverified working files. Do not change DB credentials on an existing
PostgreSQL volume without a separate credential-rotation procedure.
Deployment values come from the explicitly selected env file; inherited shell
values with those names are removed before Compose runs. Keep this file
self-contained rather than referring to unrelated shell variables.

The image entry point `python -m app.deployment` validates production config,
reads the database's Alembic revision, and starts exactly one Uvicorn worker only
when it matches the image's single migration head. Ordinary startup does not run
DDL, initialize an empty database, or upgrade an older schema. Database connection
attempts use a five-second connection timeout, with five-second statement and
three-second lock timeouts for the revision check. `--check` remains configuration-only
without database access; `--migrate` explicitly runs `alembic upgrade head`, verifies
the resulting revision and exits without starting API or scheduler. The release
helper remains the supported path for applying migrations; do not run another
migration command concurrently. Invalid history requires a separate data decision.

API and PostgreSQL both use `restart: unless-stopped`. With Docker enabled at boot,
an unexpectedly exited API or a host/Docker restart brings back the same approved
container. If PostgreSQL is not ready yet, runtime startup may fail and retry the
read-only revision check; these retries never execute migrations. A manually
stopped API remains stopped until explicitly started. Docker health status alone
does not restart an otherwise running process, and this policy does not replace
reviewing persistent startup failures. Existing deployments acquire this policy
when redeployed with the new production Compose file; no server-side `docker update`
or database reset is needed.

`GET /health` is liveness; `GET /db-health` returns 200 when PostgreSQL responds,
otherwise a safe 503. Production logs retain event identifiers, request context
and exception types while omitting SQL values, arbitrary dependency messages,
request/access logs and tracebacks. Detailed debugging should use controlled
local reproduction instead of enabling sensitive production trace output.

To reproduce the image acceptance checks locally without touching an existing DB:

```bash
docker build -t lifelikegame-backend:check ./backend
python backend/scripts/smoke_release.py --image lifelikegame-backend:check
```

The smoke script creates randomly named containers/network, verifies read-only
refusal of uninitialized schema and explicit migration, authenticated task/reward
flows, API process-exit and DB-outage recovery without migration or lost data, and
migration refusal on invalid test history. It removes only its own resources.
It never restarts the Docker daemon or host; actual server reboot acceptance is
a separate scheduled/manual step after deployment.

## Local Development

Backend:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

## Tests

Backend tests use Pytest. Make sure `TEST_DATABASE_URL` points to an available test database, then run:

```bash
cd backend
pytest
```

The test suite covers users, authentication, goals, tasks, task schedules, task instances, points, rewards, redemptions, scoring schemes, and workflows.

## Main API Areas

Public endpoints:

- `POST /auth/signup`: Create a user account
- `POST /auth/login`: Log in and receive a JWT
- `GET /health`: API health check
- `GET /db-health`: Database health check

JWT-protected endpoint groups:

- `/users`: User information
- `/goals`: Goal management
- `/tasks`: Task management
- `/task_schedules`: Task schedules
- `/task_instances`: Task instances
- `/scoring_schemes`: Scoring schemes
- `/point_ledgers`: Point ledger records and balance
- `/rewards`: Reward management
- `/redemptions`: Redemption records
- `/workflows`: Combined business workflows
- `/ai-planner`: AI plan generation

### Standalone todos and point posting

`POST /workflows/tasks` creates a task and its optional schedule in one transaction.
The top-level `goal_id` may be omitted or `null` for an ordinary todo, or set to
one of the authenticated user's goals. Existing `/workflows/goals/{goal_id}/tasks`
and `/goals/{goal_id}/tasks` routes remain available. `POST /tasks` creates a
standalone task without a schedule.

Standalone tasks have no scoring scheme and reject scoring configuration. They
use the same one-time/daily/weekly/monthly schedules as goal tasks. Complete a
standalone instance with `POST /task_instances/{id}/complete` and `{}`: its score
stays zero and no point ledger entry is created. Goal instances can also omit
`completion_level` when their saved scoring snapshot has exactly one level;
multiple levels still require an explicit selection.

`POST /point_ledgers` now returns **403** for authenticated clients (**401** for
unauthenticated requests). Task completion and reward redemption post entries
internally; listing, balance, and reconciliation endpoints remain readable.

These changes require migration `e8a4c2b6d901`. Apply it only after separately
approving the target database migration. Existing goal tasks are preserved; a
downgrade refuses to proceed while any standalone tasks remain, including
soft-deleted ones, rather than deleting or reassigning them.

### Player progress

`GET /progress` returns only the authenticated player's completed-today/total
counts, current/longest streaks, total damage, current Boss, round roster, and
defeated count. The completion response also includes a `progress` summary.
No public endpoint can write completion history or set Boss HP.

Only newly completed task instances create a history row. Existing DONE
instances are not backfilled, including when retried or rescored; existing
points are preserved. All players start at zero damage with a 2-HP slime.
Ordinary todos count for streaks but not damage. Each goal-task completion
deals exactly one damage, including zero-point scoring levels. Retries and
score adjustments never add another history row or damage.

Boss base HP is `2, 4, 7, 12, 20, 30`. After six defeats the cycle repeats,
adding 30 HP per round (`32, 34, 37, 42, 50, 60` in round two). Artwork remains
a frontend concern; stable Boss IDs identify the assets.

Streaks use the first actual completion time in the player's IANA timezone,
not the task's scheduled date. At least one completion makes a local day active.
A streak ending yesterday stays active during today; missing an entire day
breaks it. Historical local dates/timezone snapshots are retained when the
user's timezone changes. Task/goal deletion does not remove earned progress.

Migration `f2b8d6a0c413` creates empty history, without altering legacy tasks or
points. Completion writes, points, and progress records share the existing UoW.
Downgrade (including generated offline SQL) refuses to discard nonempty history.
Apply database migrations only after separately approving the target database.

## AI Planner Workflow

The AI Planner lives in `backend/app/ai_planner`. It builds a prompt from the user input and conversation history, sends it to the Gemini API, and expects the model to return JSON only.

The main AI response statuses are:

- `need_more_info`: More information is required before a plan can be generated
- `plan_ready`: A plan preview is ready for the user to review
- `start_generate`: The user has confirmed that the plan should be created

The frontend AI page displays the plan preview. After user confirmation, the frontend calls:

```text
POST /workflows/ai/confirm
```

The backend then creates the goal, tasks, and task schedules from the AI-generated plan.

## Business Flow

1. The user signs up and logs in.
2. The user creates a goal manually or generates one through AI Planner.
3. The user creates tasks under the goal.
4. The user configures daily or weekly schedules for those tasks.
5. The system generates task instances for matching dates.
6. The user completes task instances and selects a completion level.
7. The system writes point ledger records based on the scoring scheme.
8. The user redeems rewards using earned points.

## Notes

- The frontend currently uses React + Vite + JSX, not TypeScript.
- Frontend styling is mainly defined in `frontend/src/styles.css`; Tailwind is not configured.
- Some update and delete routes use `POST /resource/{id}` or `POST /resource/{id}/delete` instead of traditional REST `PUT/PATCH/DELETE` routes.
- AI Planner requires `AI_API_KEY` and `AI_MODEL`; without them, AI generation will not work.
- `DATABASE_URL` is required for backend startup. The app raises an error if it is missing.


## Demo Account

Email: user@example.com
Password: string
