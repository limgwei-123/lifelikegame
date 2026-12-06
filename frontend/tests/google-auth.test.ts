import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SessionController } from '../src/session/controller.ts';
import { ApiClient, ApiError } from '../src/api/client.ts';
import { getAuthMethods, linkGoogle, unlinkGoogle, safeGoogleAvatar, linkGoogleFromChooser } from '../src/api/auth.ts';
import { chooseGoogleToken, googleFailure } from '../src/features/auth/googleFlow.ts';
import { resetPasswordAndClearSession } from '../src/features/auth/recovery.ts';

const user = { id: '806bcba0-7adc-4c6f-88f0-b824ab827431', email: 'player@example.com',
  current_value: 0, display_name: null, avatar_key: 'leaf', timezone: 'Asia/Kuala_Lumpur' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

test('direct Google chooser binds once without an intermediate form', async () => {
  const context={token:'app',revision:1};
  let choices=0, writes=0;
  const api=new ApiClient('https://api.test',()=>context,()=>{},async(url,options)=>{
    assert.equal(String(url),'https://api.test/auth/google/link');
    assert.deepEqual(JSON.parse(String(options?.body)),{id_token:'google-token'});
    writes++; return new Response(null,{status:204});
  });
  assert.equal(await linkGoogleFromChooser(api,context,()=>true,async()=>{ choices++; return 'google-token'; }),true);
  assert.equal(choices,1); assert.equal(writes,1);
});

test('cancelled or stale Google chooser never submits a binding', async () => {
  const context={token:'app',revision:1};
  const api=new ApiClient('https://api.test',()=>context,()=>{},async()=>{ throw new Error('must not submit'); });
  assert.equal(await linkGoogleFromChooser(api,context,()=>true,async()=>null),false);
  assert.equal(await linkGoogleFromChooser(api,context,()=>false,async()=> 'late-token'),false);
  const aborted=new AbortController(); aborted.abort();
  assert.equal(await linkGoogleFromChooser(api,context,()=>true,async()=> 'token',aborted.signal),false);
});

test('Google avatar accepts only safe Google HTTPS images and supports older methods responses', async () => {
  const photo='https://lh3.googleusercontent.com/a/photo';
  assert.equal(safeGoogleAvatar(photo),photo);
  for(const value of ['http://lh3.googleusercontent.com/a','https://evil.example/a','https://googleusercontent.com.evil.example/a',
    'https://user@lh3.googleusercontent.com/a','https://lh3.googleusercontent.com:444/a','https://lh3.googleusercontent.com/a\n',null,123]) {
    assert.equal(safeGoogleAvatar(value),null);
  }
  const context={token:'app',revision:1};
  for(const linked of [true,false]) {
    const api=new ApiClient('https://api.test',()=>context,()=>{},async()=>json({password_enabled:true,google_linked:linked,google_avatar_url:photo}));
    assert.equal((await getAuthMethods(api,context)).google_avatar_url,linked ? photo : null);
  }
  const older=new ApiClient('https://api.test',()=>context,()=>{},async()=>json({password_enabled:true,google_linked:true}));
  assert.equal((await getAuthMethods(older,context)).google_avatar_url,null);
});
function setup(fetcher: typeof fetch) {
  const store = { value: null as string | null, async read() { return this.value; }, async write(value: string | null) { this.value = value; } };
  return { store, session: new SessionController(store, 'https://api.test', fetcher) };
}
test('Google validates me and stores only app token, never Google identity', async () => {
  const calls: string[] = [];
  const { session, store } = setup(async (url, init) => {
    calls.push(String(url));
    if (String(url).endsWith('/auth/google')) {
      assert.deepEqual(JSON.parse(String(init?.body)), { id_token: 'google-private-token' });
      assert.equal((init?.headers as Record<string, string>).Authorization, undefined);
      return json({ access_token: 'app-token' });
    }
    return json(user);
  });
  assert.equal(await session.signInGoogle(async () => 'google-private-token'), true);
  assert.equal(store.value, 'app-token');
  assert.equal(session.getSnapshot().user?.id, user.id);
  assert.equal(calls.length, 2);
  assert.ok(!JSON.stringify(session.getSnapshot()).includes('google-private-token'));
});
test('Google cancellation makes no API request and no login error', async () => {
  const { session, store } = setup(async () => { throw new Error('must not fetch'); });
  assert.equal(await session.signInGoogle(async () => null), false);
  assert.equal(session.getSnapshot().error, null);
  assert.equal(session.getSnapshot().pending, false);
  assert.equal(store.value, null);
});
test('late native chooser cannot restore a logged out session', async () => {
  let resolve!: (token: string) => void;
  const choice = new Promise<string>(yes => { resolve = yes; });
  let calls = 0;
  const { session, store } = setup(async () => { calls++; return json(user); });
  const signing = session.signInGoogle(() => choice);
  await session.logout(); resolve('late-google-token');
  assert.equal(await signing, false);
  assert.equal(calls, 0); assert.equal(store.value, null);
  assert.equal(session.getSnapshot().status, 'signedOut');
});
test('existing email gives actionable link hint and no session', async () => {
  const { session, store } = setup(async () => json({ code: 'GOOGLE_LINK_REQUIRED' }, 409));
  assert.equal(await session.signInGoogle(async () => 'token'), false);
  assert.match(session.getSnapshot().error!, /原密码/);
  assert.equal(store.value, null);
});
test('failed Google me validation and token persistence cannot report success', async () => {
  for (const failStorage of [false, true]) {
    const { session, store } = setup(async url => String(url).endsWith('/auth/google')
      ? json({ access_token: 'app-token' }) : json(failStorage ? user : {}));
    if (failStorage) store.write = async () => { throw new Error('disk'); };
    assert.equal(await session.signInGoogle(async () => 'token'), false);
    assert.equal(session.getSnapshot().status, 'signedOut');
    assert.equal(store.value, null);
  }
});
test('binding uses current auth and invalid Google identity does not expire app session', async () => {
  let expired = 0;
  const context = { token: 'app-token', revision: 1 };
  const client = new ApiClient('https://api.test', () => context, () => { expired++; }, async (_, init) => {
    assert.equal((init?.headers as Record<string,string>).Authorization, 'Bearer app-token');
    assert.deepEqual(JSON.parse(String(init?.body)), { id_token: 'google-token' });
    return json({ code: 'GOOGLE_AUTH_INVALID' }, 401);
  });
  await assert.rejects(linkGoogle(client, context, 'google-token'), (e: unknown) => e instanceof ApiError && /Google/.test(e.message));
  assert.equal(expired, 0);
  const stale = new ApiClient('https://api.test', () => context, () => { expired++; }, async () => json({ detail:'Not authenticated' },401));
  await assert.rejects(linkGoogle(stale, context, 'token'));
  assert.equal(expired, 1);
});

test('unlink uses DELETE and current session without sending a password or accepting a target user', async () => {
  const context = { token:'app-token',revision:1 };
  const api=new ApiClient('https://api.test',()=>context,()=>{},async(url,options)=>{
    assert.equal(String(url),'https://api.test/auth/google/link');
    assert.equal(options?.method,'DELETE');
    assert.equal(options?.body,undefined);
    assert.equal((options?.headers as Record<string,string>).Authorization,'Bearer app-token');
    return new Response(null,{status:204});
  });
  await unlinkGoogle(api,context);
});
test('auth methods fail closed on invalid response', async () => {
  const context = { token: 'app', revision: 1 };
  for (const value of [null, {}, { password_enabled: 'yes', google_linked: false }]) {
    const api = new ApiClient('https://api.test', () => context, () => {}, async () => json(value));
    await assert.rejects(getAuthMethods(api, context));
  }
});
test('native flow configures explicit audience, checks Play Services and chooses account', async () => {
  const calls: string[] = [];
  const token = await chooseGoogleToken({
    configure: params => { assert.deepEqual(params, { webClientId: 'web-client', offlineAccess: false, autoSelectOnSignIn: false }); calls.push('configure'); },
    checkPlayServices: async () => { calls.push('play'); },
    presentExplicitSignIn: async () => { calls.push('choose'); return { type: 'success', data: { idToken: 'private' } }; },
  }, 'web-client');
  assert.equal(token, 'private'); assert.deepEqual(calls, ['configure','play','choose']);
});
test('native cancellation stays silent and missing config/token/services fail safely', async () => {
  const native = { configure() {}, async checkPlayServices() { return true; }, async presentExplicitSignIn() { return { type: 'cancelled' }; } };
  assert.equal(await chooseGoogleToken(native, 'web'), null);
  await assert.rejects(chooseGoogleToken(native, ''), /Google/);
  await assert.rejects(chooseGoogleToken({ ...native, presentExplicitSignIn: async () => ({ type:'success',data:{} }) }, 'web'), /Google/);
  await assert.rejects(chooseGoogleToken({ ...native, checkPlayServices: async () => false }, 'web'), /Google Play/);
  assert.equal(googleFailure({ code: 'SIGN_IN_CANCELLED' }), null);
  assert.ok(!googleFailure(new Error('secret-token'))!.message.includes('secret-token'));
});

test('Google provider outage is actionable and stale login cannot replace a newer password login', async () => {
  const { session, store } = setup(async url => String(url).endsWith('/auth/login') ? json({ access_token:'password-app-token' }) : json(user));
  assert.equal(await session.signInGoogle(async () => { throw googleFailure({ code:'PLAY_SERVICES_NOT_AVAILABLE' }); }), false);
  assert.match(session.getSnapshot().error!, /Google Play/);
  let resolve!: (token: string) => void;
  const choice = new Promise<string>(yes => { resolve = yes; });
  const google = session.signInGoogle(() => choice);
  assert.equal(await session.signIn(user.email, 'original-password'), true);
  resolve('stale-google-token');
  assert.equal(await google, false);
  assert.equal(store.value, 'password-app-token');
});

test('first-password reset clears the revoked current session but never clears a newer login', async () => {
  for (const replacement of [false, true]) {
    let finish!: () => void;
    const reply = new Promise<void>(yes => { finish = yes; });
    const { session, store } = setup(async url => {
      if (String(url).endsWith('/auth/reset-password')) { await reply; return new Response(null,{status:204}); }
      return String(url).endsWith('/auth/login') ? json({access_token:'app-token'}) : json(user);
    });
    await session.signIn(user.email, 'password');
    const reset = resetPasswordAndClearSession(session, user.email, 'x'.repeat(43), 'new-password');
    if (replacement) await session.signIn(user.email, 'replacement-password');
    finish(); await reset;
    assert.equal(session.getSnapshot().status, replacement ? 'signedIn' : 'signedOut');
    assert.equal(store.value, replacement ? 'app-token' : null);
  }
});
