# Lifelikegame frontend

React Native + Expo Router + TypeScript; one codebase for Android and Web.
Packages 1–6 include email authentication, session handling, shared UI/theme,
首页 / 待办 / 冒险 / 我的 navigation, real homepage task workflows, boss adventure, and
account/appearance settings, goal/scoring/reward management and AI planning.

The AI planning entry in My is temporarily commented out. Its route and existing
implementation remain available for later restoration.
AI planning supports follow-up conversation and an editable draft of 1–3
daily/weekly tasks, with owned scoring-scheme selection. Generation saves only
a draft. Confirmation first saves the edited revision, then posts only its
returned draft ID to `/workflows/ai/confirm` through the Home write queue.
An uncertain confirmation retries that same ID, never silently saving another
revision. The backend rejects already-consumed drafts, preventing duplicate
goal creation. Confirmed plans refresh Home/management and follow ordinary
task completion, scoring and boss rules.

Conversation/draft state stays in memory across tab navigation and is cleared
on reload/logout. No chat archive is included. Generation waits up to 75 seconds
(three backend SDK attempts of 20 seconds plus backoff); ordinary calls retain 15 seconds.
Quota/configuration/timeout errors preserve input and offer manual recovery.
Configure `AI_API_KEY` and `AI_MODEL` only on the backend; never expose vendor
keys through Expo public environment variables.

My also opens goals, scoring schemes, rewards and the read-only points ledger.
Goals may include dates and free-form progress; new task forms use saved goals
and schemes immediately. Scheme changes affect new tasks, preserving existing
task/occurrence scoring snapshots. Deleting goals hides their unfinished tasks;
earned points and completed history remain.

Each reward can be redeemed once. Confirmation rechecks the offer; only a
successful backend transaction changes the balance. Concurrent clicks share one
write, failures preserve points, and late responses cannot affect another login.
Resume refreshes previously requested management data. Redemption history keeps
the original reward snapshot after renaming/deletion; ledger dates come from
the backend player date. Secondary routes stay inside My with the same navigation.
Pressing the My tab always opens its profile/menu root, including after visiting
rewards through header points or coaching. Goal, scoring and reward list pages
share Home's compact upper-right add action. Reward coaching highlights that
header action; editor save controls remain inside their forms.

My opens profile, password and appearance sheets. Nickname, built-in avatar and
IANA timezone save through `PATCH /users/me`, sharing the serialized authenticated
queue with task reads/writes to avoid stale profile/balance updates. A timezone
change refreshes the server's player date/progress. The approved adventurer art
is reused with small badges for the existing `leaf/tree/sun/book` avatar keys.
Email is displayed; changing email and Google login remain outside this round.

Password changes call the existing endpoint, clear the local session on success
and return to login; the backend revokes old credentials. Wrong current passwords
stay in the form. Passwords are never saved in snapshots, preferences or storage.

Appearance supports light/dark/system and blue/green/purple/orange accents, saved
per device/browser as `lifelikegame_appearance_v1`. Web uses localStorage; native
uses a separate SecureStore key. It survives logout and is intentionally shared
by accounts on that device. Invalid stored formats fall back to system/blue;
storage failures keep the last saved settings and show a retry message. No new
backend schema or cross-device theme sync is required.

Adventure displays `/progress` HP, round, position and roster in a full page and
a compact homepage card. All six original illustrations are bundled under
`assets/bosses/`, keyed by the backend boss IDs. Goal completions can show a
single short hit/defeat notification; todos never fabricate damage. Refresh,
navigation and account changes do not replay awards. Feedback only describes a
confirmed server transition, and all gameplay mutations remain backend-owned.
Animations respect Web/native reduced-motion preferences, stop on cleanup and
run only for completion feedback; there are no idle animation loops.

The homepage stays on the server's today, showing its date without a calendar
selector. It uses the player's streak and balance; shows overdue
pending work today; supports once/daily/weekly/monthly task creation, optional
goals and scoring schemes, snapshot scoring, completion-driven recurrence,
task edits, pause/resume and deletion. Date/month browsing only reads records.
Entry/resume may repair current work once per player day; rule changes and
restoring a paused task explicitly repair it as part of that action. No timer
or frontend midnight scheduler runs.

Task creation defaults to no goal. Web uses a native dropdown; Android/iOS use
a bottom-sheet selection list. Changing or clearing a goal resets the scoring
selection to the system default; scoring controls appear only for goal tasks.
Home omits the completion/pending summary card. Goal cards keep native finger swiping and support mouse dragging on Web when they overflow, without changing the selected goal while dragging. The compact goal strip sits between the boss card and task list. It shows counts
for the currently displayed occurrences, filters the task list on selection and
opens the existing goal editor. Adding a task under a goal filter preselects that
goal. These counts are not lifetime goal completion percentages. The task-list
heading has a compact add action instead of a fixed full-width footer. 待办 is
the second tab. Its week strip expands to a month grid inline, pushing the list
down instead of opening a modal. Selecting a date lists pending active occurrences
from that date onward, grouped chronologically. It initially reads the selected
month and next month through existing APIs; load more extends the range one month.
It never generates future repeats for display. Returning Home restores server
today; returning to 待办 preserves its selected date during the session. Task
forms, completion and management actions are shared. There is no manual refresh icon; entry/resume and task
writes continue refreshing data through the existing controller.

First login on each device/account opens a contextual spotlight walkthrough over
real controls: add task, optional goal picker, home goals, boss, header points
and adding a reward on the actual rewards page. Reward coaching encourages
personal treats and rest; it creates and redeems nothing automatically.
The first Next action opens the blank task form and advances once. Finishing the
coach returns Home. A reward explicitly added from its final step returns Home
only after saving successfully; failed saves stay editable, and ordinary reward
management keeps its existing navigation.
The uncovered control remains interactive; the form walkthrough saves no tasks.
Modal targets use their own scroll viewport, tooltips scroll on short screens,
and keyboard focus stays within the current target and coach controls. Close,
skip or finish persists completion; later logins/reloads stay closed. Header help
returns to Home and reopens at step 1 without clearing completion. The empty-home
add-task CTA remains available; task forms have no duplicate onboarding message.
Completion is stored as `lifelikegame_tutorial_v1_<user-id>` in Web localStorage
or native SecureStore. Unavailable preferences never block task creation; seen
state then lasts only for the current mounted session.

Scoring choices and saved scheme previews open in numeric ascending order;
equal scores preserve their existing order, and occurrence scoring snapshots
are never rewritten for display. Web dialogs use the visual viewport bounds
(including zoom and viewport resize), center with visible margins, and scroll
their contents internally while keeping the close control outside the scroller.

Task text and repeating rules are saved separately because the backend exposes
separate writes. Rule changes apply to subsequent occurrences; existing current
dates are retained. One-time dates are chosen when creating a task. Deleted task
completions remain history and display “已删除的任务” because their original title
is not stored in the occurrence response. A completion's real action date drives
streaks and today's count; its scheduled date remains the history/calendar date.
The header flame opens a monthly activity sheet using authenticated
`GET /progress/activity?year=...&month=...`. It shows recorded local completion
dates, the current streak start and longest streak, retaining history after task
deletion or timezone changes. Closing or switching months ignores late responses;
errors show retry instead of inferred activity. Header points open rewards.

## Start Web

Use Node 24.3+ (this checkout was verified on 24.20) and a running Docker backend.
From the project root, check `docker info` first. If Docker is unavailable, stop
and ask the user to start it. Do not automatically migrate an existing database.
The backend schema must already match its current Alembic head.

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run web
```

Open http://localhost:5173. Set `EXPO_PUBLIC_API_URL` in `.env.local` to the actual
API origin and restart Expo after changing it. The old `VITE_API_BASE_URL` is no
longer used. EXPO_PUBLIC variables are bundled public configuration, never secrets.

For Web in Docker, rebuild the frontend and replace the old dependency volume:

```powershell
docker compose up -d --build --renew-anon-volumes frontend
```

The Compose API/database must already be usable. Production Web hosting needs
SPA fallback to `index.html` for `/login`, `/me` and other Expo routes, plus an
explicit HTTPS API URL and backend CORS origin. `dist/` is generated, not source.

## Android

Run Expo on the host, not inside the Web container:

```powershell
cd frontend
npm run android
```

This opens an available Android emulator/device. Alternatively run `npm run dev`
and scan the QR code with a compatible Expo Go build on the same LAN. Configure
`EXPO_PUBLIC_API_URL=http://10.0.2.2:8000` for the Android emulator, or your PC's
LAN IP for a physical phone. A phone's localhost refers to the phone itself.
Without an explicit URL, development uses Metro's host with port 8000.
For a release build always configure the real HTTPS API URL; do not use a local
review URL. Store signing and Google Play publication are outside package 1.

Native credentials use Expo SecureStore. Web uses sessionStorage: refresh restores
the session in that tab, closing the tab ends its storage lifetime. Passwords are
never stored. Expired tokens return to login; temporary connectivity failures offer
retry rather than discarding a saved session. There is no refresh-token endpoint.

## Verification

```powershell
npm test
npm run typecheck
npm run build
npm run build:android
npx expo install --check
```

Android export checks the bundle; it does not replace a real device test or create
a signed APK/AAB. Builds write ignored `dist/` and `dist-android/` directories.

Dependency audit currently reports a moderate glob-pattern denial-of-service
advisory in Expo's fingerprint tooling (`@expo/fingerprint` → `minimatch@10`).
It is build tooling, not the app's task or authentication path. The unrelated
Windows cross-spawn advisory was resolved by updating its lockfile to 7.1.2. npm's proposed
automatic fix downgrades Expo to SDK 52, so it is not applied. Recheck when
updating Expo; do not use `npm audit fix --force` on the locked SDK blindly.

Optional browser integration, with Web running and **only a disposable backend**
configured in `.env.local` (creates one test account per run):

```powershell
npx playwright install chromium
$env:E2E_DISPOSABLE_API = '1'
$env:E2E_API_URL = 'http://localhost:8001'
npx playwright test
```

Set `E2E_BROWSER_CHANNEL=msedge` to use installed Edge instead of downloading
Chromium. Test results and screenshots are ignored. The suite covers real signup,
wrong/correct password, tab navigation, refresh, logout and protected links; it
simulates only the `/users/me` expired-token response. The task workflow creates
its own test account/data in that disposable API and covers plain/scored tasks,
snapshots, daily/weekly/monthly rules, next occurrences, overdue work, editing,
pause/resume/delete and a simulated failed completion. It never targets the
existing development database automatically. The adventure suite additionally
uses real workflow/completion APIs to finish the first six bosses, verifies the
second-round slime at 32 HP, and checks reduced motion and account isolation.
The account suite also verifies profile persistence/validation/failure, timezone
dates, live system appearance, real browser-storage errors and password revocation.
The management suite uses real UI/API writes for goal and scoring CRUD, old/new
scoring snapshots, reward confirmation, retained redemption history and ledger
balance; only the insufficient-points response is simulated to verify recovery.
The AI suite additionally requires the named `lifelikegame-frontend-review-api`
Docker container (or `E2E_AI_CONTAINER`, e.g. `lifelikegame-frontend-acceptance-api`)
and its `frontend_review` database. Its guarded Python fixture
seeds an actual saved draft for the browser's simulated vendor reply; authenticated
revision/confirmation, goal/task creation and subsequent scoring are real API calls.
It drops the first successful confirmation response and verifies same-ID recovery
without a second revision/goal. This does not verify a live Gemini call.


### Languages

The app follows the device/browser's primary language by default: Chinese variants
use Simplified Chinese, and all other languages use English. In Me → Language,
players can choose Follow device, 简体中文 or English. The owned account preference
is stored by PATCH /users/me (`language`: `system`, `zh-CN`, `en`). Existing users
receive `system` through Alembic migration `b8d0f3a5c721`; run normal deployment
migrations before serving the updated API. The upgrade does not change user data,
points, timezone or progress. Downgrade refuses to discard explicit language choices.

UI translations are bundled in `src/i18n/en.ts`, so auth and offline errors do not
need a translation API. Device storage caches the last preference; the signed-in
account is authoritative. User-written tasks, goals, rewards and grade names are
never translated. Dates use the selected UI locale while preserving player-date
arithmetic and timezone rules. English/unsupported-language browser coverage is in
`tests/e2e/i18n.spec.ts`; existing Chinese workflows use `locale: zh-CN`.
