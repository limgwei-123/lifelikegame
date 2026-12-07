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

 test('registration sends normalized username and retains email login wire format', async () => {
  const bodies: unknown[] = [];
  const { session } = setup(async (url, init) => {
    bodies.push(JSON.parse(String(init?.body || '{}')));
    return String(url).endsWith('/auth/login') ? json({access_token:'app'}) : json(user);
  });
  assert.equal(await session.signUp('  Player_1  ', user.email, 'password123'), true);
  assert.deepEqual(bodies[0], {username:'player_1', email:user.email, password:'password123'});
  await session.signIn('  PLAYER_1  ', 'password123');
  assert.deepEqual(bodies[1], {email:'PLAYER_1', password:'password123'});
});

test('initial credentials clear only their captured session after success, never a newer login', async () => {
  for (const replacement of [false, true]) {
    let finish!: () => void;
    const reply = new Promise<void>(yes => { finish = yes; });
    const { session, store } = setup(async (url, init) => {
      if (String(url).endsWith('/auth/set-password')) {
        assert.deepEqual(JSON.parse(String(init?.body)), {username:'player_1',new_password:'new-password'});
        assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer app-token');
        await reply; return new Response(null,{status:204});
      }
      return String(url).endsWith('/auth/login') ? json({access_token:'app-token'}) : json(user);
    });
    await session.signIn(user.email, 'password');
    const setting = session.setInitialPassword(' Player_1 ', 'new-password');
    assert.equal(await session.setInitialPassword('other', 'new-password'), false);
    if (replacement) await session.signIn(user.email, 'replacement-password');
    finish(); await setting;
    assert.equal(session.getSnapshot().status, replacement ? 'signedIn' : 'signedOut');
    assert.equal(store.value, replacement ? 'app-token' : null);
    if (!replacement) assert.equal(session.getSnapshot().notice, '登录账号已创建，请重新登录。你的资料和进度已保留。');
  }
});

test('Google deletion cancels safely, guards chooser and response races, and submits once', async () => {
  for (const mode of ['cancel','stale-chooser','stale-response','success','error'] as const) {
    let finish!: (token:string|null) => void;
    const choice = new Promise<string|null>(yes => { finish=yes; });
    let respond!: () => void;
    const response = new Promise<void>(yes => { respond=yes; });
    let deletions=0;
    const { session, store } = setup(async (url, init) => {
      if(String(url).endsWith('/auth/google/delete-account')) {
        deletions++;
        assert.equal(init?.method,'POST');
        assert.deepEqual(JSON.parse(String(init?.body)),{id_token:'fresh-token'});
        await response;
        return mode === 'error' ? json({code:'GOOGLE_AUTH_INVALID'},401) : new Response(null,{status:204});
      }
      return String(url).endsWith('/auth/login') ? json({access_token:'app-token'}) : json(user);
    });
    await session.signIn(user.email,'password');
    const deletion=session.deleteGoogleAccount(()=>choice);
    assert.equal(await session.deleteGoogleAccount(async()=> 'duplicate'),false);
    if(mode==='stale-chooser') await session.signIn(user.email,'new-login');
    finish(mode==='cancel' ? null : 'fresh-token');
    // Drain chooser and the API request before replacing the active session.
    await new Promise(resolve=>setImmediate(resolve));
    if(mode==='stale-response') await session.signIn(user.email,'new-login');
    respond();
    if(mode==='error') await assert.rejects(deletion,ApiError);
    else assert.equal(await deletion,mode==='success');
    assert.equal(deletions, mode==='cancel'||mode==='stale-chooser' ? 0 : 1);
    assert.equal(store.value,mode==='success' ? null : 'app-token');
    assert.equal(session.getSnapshot().status,mode==='success' ? 'signedOut' : 'signedIn');
  }
});

test('failed credentials and aborted or failed Google chooser preserve current session', async () => {
  let writes=0;
  const {session,store}=setup(async url=>{
    if(String(url).endsWith('/auth/set-password')) return json({code:'USERNAME_TAKEN'},409);
    if(String(url).endsWith('/auth/google/delete-account')) { writes++; return new Response(null,{status:204}); }
    return String(url).endsWith('/auth/login') ? json({access_token:'app-token'}) : json(user);
  });
  await session.signIn(user.email,'password');
  await assert.rejects(session.setInitialPassword('player_1','new-password'),ApiError);
  await assert.rejects(session.deleteGoogleAccount(async()=>{throw new Error('chooser failed');}));
  const abort=new AbortController();
  assert.equal(await session.deleteGoogleAccount(async()=>{abort.abort();return 'fresh';},abort.signal),false);
  assert.equal(writes,0); assert.equal(store.value,'app-token');
});

for (const action of ['credentials', 'delete'] as const) {
  for (const replacement of [false, true]) {
    test(`successful ${action} response ignores late abort and ${replacement ? 'preserves newer login' : 'clears captured current session'}`, async () => {
      const abort = new AbortController();
      let started!: () => void, finish!: () => void;
      const requested = new Promise<void>(resolve => { started = resolve; });
      const response = new Promise<void>(resolve => { finish = resolve; });
      const path = action === 'credentials' ? '/auth/set-password' : '/auth/google/delete-account';
      const {session, store} = setup(async url => {
        if (String(url).endsWith(path)) {
          started(); await response;
          // The server accepted the mutation, but cancellation raced with delivery.
          abort.abort();
          return new Response(null, {status:204});
        }
        return String(url).endsWith('/auth/login') ? json({access_token:'app-token'}) : json(user);
      });
      await session.signIn(user.email, 'password');
      const mutation = action === 'credentials'
        ? session.setInitialPassword('player_1', 'new-password', abort.signal)
        : session.deleteGoogleAccount(async () => 'fresh-token', abort.signal);
      await requested;
      if (replacement) await session.signIn(user.email, 'replacement-password');
      finish();
      assert.equal(await mutation, !replacement);
      assert.equal(session.getSnapshot().status, replacement ? 'signedIn' : 'signedOut');
      assert.equal(store.value, replacement ? 'app-token' : null);
    });
  }
}
