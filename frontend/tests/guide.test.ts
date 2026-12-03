import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GuideController } from '../src/features/onboarding/controller.ts';
import { tutorialSteps } from '../src/features/onboarding/steps.ts';

test('first login opens tutorial once per account and manual help never resets completion', async () => {
  const disk = new Map<string, string>();
  const store = { read: async (key: string) => disk.get(key) ?? null, write: async (key: string, value: string) => { disk.set(key, value); } };
  const first = new GuideController(store, 'account-a'); await first.restore();
  assert.equal(first.getSnapshot().open, true); await first.next(); assert.equal(first.getSnapshot().step, 1);
  await first.close(); assert.equal(first.getSnapshot().completed, true);
  const restored = new GuideController(store, 'account-a'); await restored.restore(); assert.equal(restored.getSnapshot().open, false);
  restored.openTutorial(); assert.equal(restored.getSnapshot().step, 0); assert.equal(restored.getSnapshot().completed, true);
  await restored.close(); const other = new GuideController(store, 'account-b'); await other.restore(); assert.equal(other.getSnapshot().open, true);
});
test('finishing all steps closes and persists the tutorial without changing app data', async () => {
  let saved: string | null = null;
  const guide = new GuideController({ read: async () => null, write: async (_key, value) => { saved = value; } }, 'user');
  await guide.restore(); guide.previous(); assert.equal(guide.getSnapshot().step, 0);
  await guide.next(); guide.previous(); assert.equal(guide.getSnapshot().step, 0);
  for (let i = 0; i < tutorialSteps.length; i++) await guide.next();
  assert.deepEqual(guide.getSnapshot(), { ready: true, completed: true, open: false, step: 0 });
  assert.deepEqual(JSON.parse(saved!), { completed: true });
});

test('malformed or unavailable preferences keep the tutorial skippable', async () => {
  const malformed = new GuideController({ read: async () => '{bad', write: async () => {} }, 'user');
  await malformed.restore(); assert.equal(malformed.getSnapshot().open, true);
  const guide = new GuideController({ read: async () => { throw Error('blocked'); }, write: async () => { throw Error('blocked'); } }, 'user');
  await guide.restore(); await guide.close();
  assert.deepEqual(guide.getSnapshot(), { ready: true, completed: true, open: false, step: 0 });
});
test('late preference read cannot open a tutorial after its login scope stops', async () => {
  let release!: (value: string | null) => void;
  const gate = new Promise<string | null>(resolve => { release = resolve; });
  const guide = new GuideController({ read: async () => gate, write: async () => {} }, 'old-user');
  const restoring = guide.restore(); guide.stop(); release(null); await restoring;
  assert.equal(guide.getSnapshot().open, false); assert.equal(guide.getSnapshot().ready, false);
});
