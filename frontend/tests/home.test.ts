import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SessionController } from '../src/session/controller.ts';
import { HomeController } from '../src/features/home/controller.ts';
import type { Progress, TaskInstance, Task } from '../src/api/tasks.ts';
import type { User } from '../src/api/types.ts';
import type { Reward } from '../src/api/management.ts';

const user: User = { id: 'player', email: 'player@example.com', current_value: 0,
  display_name: null, avatar_key: 'leaf', timezone: 'Pacific/Kiritimati' };
const progress: Progress = { today: '2026-11-27', timezone: user.timezone, total_completed: 0, completed_today: 0,
  total_damage: 0, current_streak: 0, longest_streak: 0, defeated_bosses: 0,
  boss: { id: 'slime', name: '史莱姆', round: 1, position: 1, hp: 30, max_hp: 30 }, bosses: [] };
const task: Task = { id: 1, title: '走一走', description: null, goal_id: null, is_active: true,
  scoring_scheme_id: null, scoring_scheme_json: null, is_scoring_scheme_locked: false };
const instance: TaskInstance = { id: 1, user_id: user.id, task_id: 1, task_schedule_id: 1,
  date_instance: progress.today, status: 'todo', completion_level: null, score_awarded: 0,
  scoring_snapshot_json: null, generated_reason: 'recurring', deleted_at: null,
  created_at: '2026-11-26T20:00:00Z', updated_at: '2026-11-26T20:00:00Z' };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { resolve, promise }; }
async function fixture(intercept?: (path: string, init?: RequestInit) => Promise<Response | undefined>) {
  const paths: string[] = [];
  let token: string | null = null;
  const session = new SessionController({ read: async () => token, write: async value => { token = value; } }, 'https://api.example.test', async (url, init) => {
    const path = new URL(String(url)).pathname + new URL(String(url)).search;
    paths.push(path);
    const custom = await intercept?.(path, init); if (custom) return custom;
    if (path === '/auth/login') return json({ access_token: 'token' });
    if (path === '/users/me') return json(user);
    if (path === '/progress') return json(progress);
    if (path === '/point_ledgers/balance') return json({ balance: 0 });
    if (path === '/tasks') return json([task]);
    if (path === '/task_schedules') return json([{ id: 1, task_id: 1, schedule_type: 'daily', schedule_value_json: {}, start_date: progress.today, end_date: null }]);
    if (path.startsWith('/task_instances/pending')) return json([instance]);
    if (path.startsWith('/task_instances?')) return json(path.endsWith(progress.today) ? [instance] : []);
    if (path.startsWith('/task_instances/month')) return json([instance]);
    return json([]);
  });
  await session.signIn(user.email, 'password123');
  return { session, home: new HomeController(session), paths, storedToken: () => token };
}

test('server today is authoritative and generation runs once per player day, never on date browsing', async () => {
  const { home, paths } = await fixture();
  await home.refresh(true); await home.refresh(true);
  assert.equal(home.getSnapshot().selectedDate, progress.today);
  assert.equal(paths.filter(p => p === '/tasks_instances/generate').length, 1);
  await home.selectDate('2026-12-01');
  assert.equal(home.getSnapshot().selectedDate, '2026-12-01');
  assert.equal(paths.filter(p => p === '/tasks_instances/generate').length, 1);
  assert.ok(paths.includes('/task_instances/month?year=2026&month=12'));
});

test('upcoming loads later months, supports extending the range and keeps Home on server today', async () => {
  const { home, paths } = await fixture();
  await home.showUpcoming();
  await home.selectDate('2026-12-30');
  assert.equal(home.getSnapshot().data?.agenda?.start, '2026-12-30');
  assert.ok(paths.includes('/task_instances/month?year=2027&month=1'));
  await home.loadMoreUpcoming();
  assert.ok(paths.includes('/task_instances/month?year=2027&month=2'));
  await home.showToday();
  assert.equal(home.getSnapshot().data?.date, progress.today);
  assert.equal(home.getSnapshot().data?.agenda, undefined);
  await home.showUpcoming();
  assert.equal(home.getSnapshot().data?.date, '2026-12-30');
  assert.equal(paths.filter(p => p === '/tasks_instances/generate').length, 1);
});

test('a late date read does not publish data for the previous selection', async () => {
  const blocked = deferred<Response>(), entered = deferred<void>();
  const { home } = await fixture(async path => {
    if (path === '/task_instances?date=2026-11-28') { entered.resolve(); return blocked.promise; }
  });
  await home.refresh();
  const first = home.selectDate('2026-11-28'); await entered.promise;
  const second = home.selectDate('2026-11-29');
  blocked.resolve(json([{ ...instance, id: 8, date_instance: '2026-11-28' }]));
  await Promise.all([first, second]);
  assert.equal(home.getSnapshot().selectedDate, '2026-11-29');
  assert.deepEqual(home.getSnapshot().data?.day, []);
});

test('completion is single-flight and reconciles server progress, balance and next occurrence', async () => {
  const reply = deferred<Response>(), entered = deferred<void>();
  const { home, session, paths } = await fixture(async path => {
    if (path.endsWith('/complete')) { entered.resolve(); return reply.promise; }
  });
  await home.showUpcoming();
  const first = home.complete(instance); await entered.promise;
  assert.equal(await home.complete(instance), false);
  // Prevent a successful response from being overwritten by fixture's stale reads.
  reply.resolve(json({ task_instance: { ...instance, status: 'done' },
    next_task_instance: { ...instance, id: 2, date_instance: '2026-11-28' },
    user: { ...user, current_value: 7 }, point_ledger: { id: 1, delta: 7, entry_type: 'earn', source_type: 'task_instance', source_id: 1 },
    progress: { ...progress, completed_today: 1, current_streak: 1 } }));
  assert.equal(await first, true);
  assert.equal(paths.filter(p => p.endsWith('/complete')).length, 1);
  assert.equal(session.getSnapshot().user?.current_value, 7);
  assert.equal(home.getSnapshot().lastCompletion?.next_task_instance?.id, 2);
  assert.equal(home.getSnapshot().lastCompletion?.point_ledger?.delta, 7);
  assert.equal(home.getSnapshot().data?.agenda?.rows.find(i => i.id === 1)?.status, 'done');
  assert.equal(home.getSnapshot().data?.agenda?.rows.find(i => i.id === 2)?.date_instance, '2026-11-28');
  assert.equal(await home.complete(instance), false);
  assert.equal(paths.filter(p => p.endsWith('/complete')).length, 1);
});

test('a failed later-month read never presents old agenda rows as the new date', async () => {
  const { home } = await fixture(async path => path === '/task_instances/month?year=2027&month=1' ? json({}, 500) : undefined);
  await home.showUpcoming();
  await home.selectDate('2026-12-30');
  assert.equal(home.getSnapshot().selectedDate, '2026-12-30');
  assert.equal(home.getSnapshot().data?.agenda?.start, progress.today);
  assert.ok(home.getSnapshot().error);
  assert.equal(home.getSnapshot().loading, false);
});

test('failed completion does not award progress or mark a task complete', async () => {
  const { home, session } = await fixture(async path => path.endsWith('/complete') ? json({}, 422) : undefined);
  await home.refresh();
  assert.equal(await home.complete(instance), false);
  assert.equal(home.getSnapshot().data?.day[0].status, 'todo');
  assert.equal(session.getSnapshot().user?.current_value, 0);
  assert.equal(home.getSnapshot().lastCompletion, null);
  assert.ok(home.getSnapshot().error);
});

test('logout discards a late mutation response and queued refreshes', async () => {
  const reply = deferred<Response>(), entered = deferred<void>();
  const { home, session } = await fixture(async path => {
    if (path.endsWith('/complete')) { entered.resolve(); return reply.promise; }
  });
  await home.refresh();
  const completing = home.complete(instance); await entered.promise;
  await session.logout();
  reply.resolve(json({ task_instance: { ...instance, status: 'done' }, next_task_instance: null,
    user: { ...user, current_value: 999 }, point_ledger: null, progress }));
  assert.equal(await completing, false);
  assert.equal(session.getSnapshot().user, null);
  assert.equal(home.getSnapshot().lastCompletion, null);
});

test('extending a schedule explicitly repairs its current occurrence even after same-day repair', async () => {
  const { home, paths } = await fixture(async (path, init) => path === '/task_schedules/1'
    ? json({ ...JSON.parse(String(init?.body)), id: 1, task_id: 1 }) : undefined);
  await home.refresh(true);
  assert.equal(await home.updateSchedule(1, { schedule_type: 'daily', schedule_value_json: {}, start_date: progress.today, end_date: '2026-12-31' }), true);
  assert.equal(paths.filter(p => p === '/tasks_instances/generate').length, 2);
});

test('a saved creation is not reported as failed when the following list refresh fails', async () => {
  let saved = false;
  const { home, paths } = await fixture(async path => {
    if (path === '/workflows/tasks') { saved = true; return json({ task: { ...task, id: 2 }, schedule: null, task_instance: null }, 201); }
    if (path === '/progress' && saved) throw new Error('connection interrupted');
  });
  await home.refresh();
  assert.equal(await home.create({ goal_id: null, task: { title: '买牛奶', description: null, scoring_scheme_id: null },
    schedule: { schedule_type: 'once', schedule_value_json: {}, start_date: progress.today, end_date: null } }), true);
  assert.match(home.getSnapshot().error!, /操作已保存/);
  assert.equal(paths.filter(p => p === '/workflows/tasks').length, 1);
});

test('future occurrences cannot be completed and failed date loads retain their actual loaded date', async () => {
  const { home, paths } = await fixture(async path => path === '/task_instances?date=2026-11-28' ? json({}, 500) : undefined);
  await home.refresh();
  assert.equal(await home.complete({ ...instance, date_instance: '2026-11-28' }), false);
  assert.equal(paths.filter(p => p.endsWith('/complete')).length, 0);
  await home.selectDate('2026-11-28');
  assert.equal(home.getSnapshot().selectedDate, '2026-11-28');
  assert.equal(home.getSnapshot().data?.date, progress.today);
  assert.ok(home.getSnapshot().error);
});

test('confirmed goal damage emits one feedback event; refresh and old dismissals cannot replay or erase it', async () => {
  const { home, paths } = await fixture(async path => {
    if (path === '/tasks') return json([{ ...task, goal_id: 2 }]);
    if (path.endsWith('/complete')) return json({ task_instance: { ...instance, status: 'done' }, next_task_instance: null,
      user, point_ledger: null, progress: { ...progress, total_completed: 1, total_damage: 1,
        boss: { ...progress.boss, hp: 29 } } });
  });
  await home.refresh();
  assert.equal(await home.complete(instance), true);
  const event = home.getSnapshot().feedback;
  assert.equal(event?.kind, 'hit');
  assert.equal(event?.instanceId, instance.id);
  assert.equal(await home.complete(instance), false);
  assert.equal(home.getSnapshot().feedback, event);
  home.clearFeedback(999); assert.equal(home.getSnapshot().feedback, event);
  home.clearFeedback(instance.id); assert.equal(home.getSnapshot().feedback, null);
  await home.refresh(); assert.equal(home.getSnapshot().feedback, null);
  assert.equal(paths.filter(p => p.endsWith('/complete')).length, 1);
});

test('profile save uses PATCH and publishes real returned account; failed save retains prior user', async () => {
  let saved = user, fail = false;
  const { home, session } = await fixture(async (path, init) => {
    if (path !== '/users/me') return;
    if (init?.method === 'PATCH') {
      if (fail) return json({}, 422);
      saved = { ...saved, ...JSON.parse(String(init.body)) }; return json(saved);
    }
    return json(saved);
  });
  await home.refresh();
  assert.equal(await home.saveProfile({ display_name: '小勇者', avatar_key: 'mage', timezone: user.timezone }), true);
  assert.equal(session.getSnapshot().user?.display_name, '小勇者');
  assert.equal(session.getSnapshot().user?.avatar_key, 'mage');
  fail = true;
  assert.equal(await home.saveProfile({ display_name: '失败的名字', avatar_key: 'cleric', timezone: user.timezone }), false);
  assert.equal(session.getSnapshot().user?.display_name, '小勇者');
});

test('wrong current password stays signed in; successful password change clears token and session', async () => {
  let correct = false;
  const { home, session, storedToken } = await fixture(async path => path === '/auth/change-password'
    ? correct ? new Response(null, { status: 204 }) : json({ code: 'PERMISSION_DENIED' }, 403) : undefined);
  await home.refresh();
  assert.equal(await home.changePassword('wrong-current', 'new-secret'), false);
  assert.equal(session.getSnapshot().status, 'signedIn');
  assert.match(home.getSnapshot().error!, /当前密码/);
  assert.ok(!JSON.stringify(home.getSnapshot()).includes('new-secret'));
  correct = true;
  assert.equal(await home.changePassword('correct-current', 'new-secret'), true);
  assert.equal(storedToken(), null);
  assert.equal(session.getSnapshot().status, 'signedOut');
  assert.match(session.getSnapshot().notice!, /密码已更新/);
});

test('late password-change response cannot log out a replacement session', async () => {
  const reply = deferred<Response>(), entered = deferred<void>();
  const { home, session } = await fixture(async path => {
    if (path === '/auth/change-password') { entered.resolve(); return reply.promise; }
  });
  await home.refresh();
  const changing = home.changePassword('current-secret', 'next-secret'); await entered.promise;
  await session.logout(); await session.signIn(user.email, 'replacement-secret');
  reply.resolve(new Response(null, { status: 204 }));
  assert.equal(await changing, false);
  assert.equal(session.getSnapshot().status, 'signedIn');
});

test('timezone save refreshes server today and repairs against that day, never the device date', async () => {
  let saved = user;
  const generated: unknown[] = [];
  const { home } = await fixture(async (path, init) => {
    if (path === '/users/me') {
      if (init?.method === 'PATCH') saved = { ...saved, ...JSON.parse(String(init.body)) };
      return json(saved);
    }
    if (path === '/progress') return json({ ...progress, timezone: saved.timezone,
      today: saved.timezone === 'America/Los_Angeles' ? '2026-11-26' : progress.today });
    if (path === '/tasks_instances/generate') { generated.push(JSON.parse(String(init?.body))); return json([]); }
    if (path.startsWith('/task_instances/pending') && saved.timezone === 'America/Los_Angeles') return json([]);
  });
  await home.refresh();
  assert.equal(home.getSnapshot().selectedDate, '2026-11-27');
  await home.saveProfile({ display_name: null, avatar_key: 'knight', timezone: 'America/Los_Angeles' });
  assert.equal(home.getSnapshot().selectedDate, '2026-11-26');
  assert.equal(home.getSnapshot().data?.progress.timezone, 'America/Los_Angeles');
  assert.deepEqual(generated, [{ date_instance: '2026-11-26' }]);
});

const reward: Reward = { id: 9, user_id: user.id, title: '看电影', description: null, cost_points: 3, status: 'available',
  created_at: '2026-11-27T00:00:00Z', updated_at: '2026-11-27T00:00:00Z' };
test('AI confirmation sends only the saved draft ID and treats consumed and uncertain results distinctly', async () => {
  let mode = 'ok'; const bodies: unknown[] = [];
  const { home } = await fixture(async (path, init) => {
    if (path !== '/workflows/ai/confirm') return;
    bodies.push(JSON.parse(String(init?.body)));
    if (mode === 'consumed') return json({ code: 'AI_DRAFT_CONSUMED' }, 409);
    if (mode === 'uncertain') throw new TypeError('connection lost');
    return json({ goal: { id: 7, title: '运动', user_id: user.id, start_date: progress.today, target_date: null, current_value: null, target_value: null }, task_with_schedule_list: [{ task, schedule: null, task_instance: null }] }, 201);
  });
  await home.refresh();
  assert.equal(await home.confirmAiDraft('saved-id'), 'confirmed');
  assert.deepEqual(bodies[0], { draft_id: 'saved-id' });
  mode = 'consumed'; assert.equal(await home.confirmAiDraft('saved-id'), 'consumed');
  mode = 'uncertain'; assert.equal(await home.confirmAiDraft('saved-id'), 'retry');
});
test('resume refresh keeps previously requested management data current', async () => {
  let changed = false;
  const { home } = await fixture(async path => path === '/rewards' ? json([{ ...reward, status: changed ? 'redeemed' : 'available' }]) : undefined);
  await home.refreshManagement(); changed = true; await home.refresh(true);
  assert.equal(home.getSnapshot().management?.rewards[0].status, 'redeemed');
});

test('changed reward price requires fresh confirmation without submitting a redemption', async () => {
  const { home, paths } = await fixture(async path => path === '/rewards' ? json([{ ...reward, cost_points: 8 }]) : undefined);
  await home.refreshManagement();
  assert.equal(await home.redeemReward(reward), false);
  assert.equal(paths.filter(p => p.endsWith('/redeem')).length, 0);
  assert.match(home.getSnapshot().error!, /已变更/);
});
test('redemption is single-flight, never optimistic, and follows the returned remaining balance', async () => {
  const reply = deferred<Response>(), entered = deferred<void>();
  let balance = 10, redeemed = false;
  const { home, session, paths } = await fixture(async path => {
    if (path === '/users/me') return json({ ...user, current_value: balance });
    if (path === '/point_ledgers/balance') return json({ balance });
    if (path === '/rewards') return json([{ ...reward, status: redeemed ? 'redeemed' : 'available' }]);
    if (path.endsWith('/redeem')) { entered.resolve(); return reply.promise; }
  });
  await home.refreshManagement();
  const redeeming = home.redeemReward(reward); await entered.promise;
  assert.equal(session.getSnapshot().user?.current_value, 10);
  assert.equal(await home.redeemReward(reward), false);
  balance = 7; redeemed = true;
  reply.resolve(json({ redemption_id: 1, reward_id: 9, reward_title: reward.title, cost_points: 3, remaining_points: 7, redeemed_at: '2026-11-27T00:00:00Z' }));
  assert.equal(await redeeming, true);
  assert.equal(session.getSnapshot().user?.current_value, 7);
  assert.equal(home.getSnapshot().management?.balance, 7);
  assert.equal(await home.redeemReward(reward), false);
  assert.equal(paths.filter(p => p.endsWith('/redeem')).length, 1);
});
test('failed or late redemption responses cannot deduct points or affect a replacement session', async () => {
  const reply = deferred<Response>(), entered = deferred<void>();
  let slow = false;
  const { home, session } = await fixture(async path => {
    if (path === '/users/me') return json({ ...user, current_value: 10 });
    if (path === '/point_ledgers/balance') return json({ balance: 10 });
    if (path === '/rewards') return json([reward]);
    if (path.endsWith('/redeem')) {
      if (!slow) return json({ code: 'CONFLICT', message: 'Not Enough Points' }, 409);
      entered.resolve(); return reply.promise;
    }
  });
  await home.refreshManagement();
  assert.equal(await home.redeemReward(reward), false);
  assert.equal(session.getSnapshot().user?.current_value, 10);
  assert.match(home.getSnapshot().error!, /积分不足/);
  slow = true; const redeeming = home.redeemReward(reward); await entered.promise;
  await session.logout(); await session.signIn(user.email, 'replacement');
  reply.resolve(json({ redemption_id: 1, reward_id: 9, reward_title: reward.title, cost_points: 3, remaining_points: 7, redeemed_at: '2026-11-27T00:00:00Z' }));
  assert.equal(await redeeming, false);
  assert.equal(session.getSnapshot().user?.current_value, 10);
});


test('language saves only the current account preference and failed responses retain the old one', async () => {
  let fail = true;
  const { home, session, paths } = await fixture(async (path, init) => {
    if (path !== '/users/me' || init?.method !== 'PATCH') return;
    assert.deepEqual(JSON.parse(String(init.body)), { language: 'en' });
    return fail ? json({ message: 'Unavailable' }, 503) : json({ ...user, language: 'en' });
  });
  await home.refresh();
  const generationBefore = paths.filter(path => path === '/tasks_instances/generate').length;
  assert.equal(await home.saveLanguage('en'), false);
  assert.equal(session.getSnapshot().user?.language, undefined);
  fail = false;
  assert.equal(await home.saveLanguage('en'), true);
  assert.equal(session.getSnapshot().user?.language, 'en');
  assert.equal(paths.filter(path => path === '/tasks_instances/generate').length, generationBefore);
});
