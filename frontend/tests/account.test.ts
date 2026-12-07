import assert from 'node:assert/strict';
import { test } from 'node:test';
import { profilePayload, passwordErrors, avatars, resolveAvatarKey } from '../src/features/account/model.ts';

test('four class portraits preserve legacy avatar choices and validate canonical saves', () => {
  assert.deepEqual(avatars.map(avatar => avatar.key), ['knight', 'mage', 'ranger', 'cleric']);
  for (const [oldKey, role] of Object.entries({leaf:'knight', tree:'ranger', sun:'cleric', book:'mage'})) {
    assert.equal(resolveAvatarKey(oldKey), role);
    assert.equal(profilePayload({name:'',avatar:oldKey,timezone:'UTC'}).avatar_key, role);
  }
  for (const avatar of avatars) assert.equal(profilePayload({name:'',avatar:avatar.key,timezone:'UTC'}).avatar_key, avatar.key);
  assert.equal(resolveAvatarKey('https://example.com/image.png'), null);
});
import { AppearanceController, decodePreferences } from '../src/theme/controller.ts';

test('profile normalizes optional nickname and validates backend avatar/timezone constraints', () => {
  assert.deepEqual(profilePayload({ name: '  小勇者  ', avatar: 'book', timezone: 'Asia/Kuala_Lumpur' }),
    { display_name: '小勇者', avatar_key: 'mage', timezone: 'Asia/Kuala_Lumpur' });
  assert.equal(profilePayload({ name: '  ', avatar: 'leaf', timezone: 'UTC' }).display_name, null);
  assert.throws(() => profilePayload({ name: 'a'.repeat(31), avatar: 'leaf', timezone: 'UTC' }));
  assert.throws(() => profilePayload({ name: '名字', avatar: 'unknown', timezone: 'UTC' }));
  assert.throws(() => profilePayload({ name: '名字', avatar: 'sun', timezone: 'Not/AZone' }));
  assert.throws(() => profilePayload({ name: '名字', avatar: 'sun', timezone: '+08:00' }));
});
test('password validation catches missing current, length and confirmation without retaining values', () => {
  assert.ok(passwordErrors('', '12345678', '12345678').current);
  assert.ok(passwordErrors('old-secret', 'short', 'short').next);
  assert.ok(passwordErrors('old-secret', 'new-secret', 'different').confirm);
  assert.deepEqual(passwordErrors('old-secret', 'new-secret', 'new-secret'), {});
  assert.ok(!JSON.stringify(passwordErrors('old-secret', 'new-secret', 'different')).includes('old-secret'));
});
test('appearance restores validated local values and rejects malformed or unknown settings', async () => {
  assert.deepEqual(decodePreferences('{"mode":"dark","accent":"purple","password":"ignored"}'), { mode: 'dark', accent: 'purple' });
  assert.deepEqual(decodePreferences('{broken'), { mode: 'system', accent: 'blue' });
  assert.deepEqual(decodePreferences('{"mode":"unknown","accent":"red"}'), { mode: 'system', accent: 'blue' });
  assert.deepEqual(decodePreferences('{"mode":["dark"],"accent":["purple"]}'), { mode: 'system', accent: 'blue' });
  let stored = '{"mode":"dark","accent":"green"}';
  const controller = new AppearanceController({ read: async () => stored, write: async value => { stored = value; } });
  await controller.restore();
  assert.equal(controller.getSnapshot().preferences.mode, 'dark');
  assert.equal(await controller.save({ mode: 'light', accent: 'purple' }), true);
  const restored = new AppearanceController({ read: async () => stored, write: async () => {} });
  await restored.restore();
  assert.deepEqual(restored.getSnapshot().preferences, { mode: 'light', accent: 'purple' });
});
test('appearance storage failure keeps previous settings and never blocks account access', async () => {
  const controller = new AppearanceController({ read: async () => { throw new Error('storage denied'); }, write: async () => { throw new Error('storage full'); } });
  await controller.restore();
  assert.equal(controller.getSnapshot().ready, true);
  assert.equal(await controller.save({ mode: 'dark', accent: 'orange' }), false);
  assert.deepEqual(controller.getSnapshot().preferences, { mode: 'system', accent: 'blue' });
  assert.ok(controller.getSnapshot().error);
});

test('appearance writes are single-flight and restore cannot overwrite an in-flight user choice', async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const writes: string[] = [];
  const controller = new AppearanceController({ read: async () => null, write: async value => { writes.push(value); await pending; } });
  await controller.restore();
  const saving = controller.save({ mode: 'dark', accent: 'purple' });
  assert.equal(await controller.save({ mode: 'light', accent: 'orange' }), false);
  await controller.restore();
  release(); assert.equal(await saving, true);
  assert.equal(writes.length, 1);
  assert.deepEqual(controller.getSnapshot().preferences, { mode: 'dark', accent: 'purple' });
});

import * as accountModel from '../src/features/account/model.ts';
import { isUser } from '../src/api/types.ts';
test('credential creation validates ASCII username separately from nickname and password confirmation', () => {
  for(const username of ['', 'ab', 'a'.repeat(31), '冒险者', 'a-b', 'a b', 'ａｂｃ']) {
    assert.ok(accountModel.credentialErrors(username,'new-password','new-password').username);
  }
  assert.deepEqual(accountModel.credentialErrors(' Player_1 ','new-password','new-password'),{});
  assert.ok(accountModel.credentialErrors('player','short','short').next);
  assert.ok(accountModel.credentialErrors('player','new-password','different').confirm);
});
test('me accepts nullable or omitted older username but rejects malformed username values', () => {
  const user={id:'user',email:'player@example.com',current_value:0,display_name:null,avatar_key:'leaf',timezone:'UTC'};
  for(const username of [null,undefined,'player_1']) assert.equal(isUser({...user,username}),true);
  for(const username of [123,{},false]) assert.equal(isUser({...user,username}),false);
});
