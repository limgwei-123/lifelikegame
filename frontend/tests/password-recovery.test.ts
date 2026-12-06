import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiClient, ApiError } from '../src/api/client.ts';
import { requestRecovery, verifyRecoveryCode, submitReset } from '../src/features/auth/recovery.ts';

test('recovery requests never send an existing session token', async () => {
  const calls: { url: string; auth: string | undefined; body: unknown }[] = [];
  const api = new ApiClient('https://api.example.test', () => ({ token: 'existing-session', revision: 1 }), () => {}, async (url, options) => {
    calls.push({ url: String(url), auth: (options?.headers as Record<string, string>).Authorization, body: JSON.parse(String(options?.body)) });
    return String(url).endsWith('/verify-reset-code') ? new Response(JSON.stringify({ reset_token: 'x'.repeat(43) })) : new Response(null, { status: 204 });
  });
  await requestRecovery(api, ' person@example.com ', 'en');
  const token = await verifyRecoveryCode(api, 'person@example.com', '012345');
  await submitReset(api, 'person@example.com', token, 'new-password');
  assert.deepEqual(calls, [
    { url: 'https://api.example.test/auth/forgot-password', auth: undefined, body: { email: 'person@example.com', language: 'en' } },
    { url: 'https://api.example.test/auth/verify-reset-code', auth: undefined, body: { email: 'person@example.com', code: '012345' } },
    { url: 'https://api.example.test/auth/reset-password', auth: undefined, body: { email: 'person@example.com', reset_token: 'x'.repeat(43), new_password: 'new-password' } },
  ]);
});

test('invalid code error has recovery-specific copy without raw token', async () => {
  const api = new ApiClient('', () => null, () => {}, async () => new Response(JSON.stringify({ code: 'PASSWORD_RESET_INVALID' }), { status: 400 }));
  await assert.rejects(verifyRecoveryCode(api, 'person@example.com', '012345'), e => e instanceof ApiError && e.message === '验证码不正确、已过期或尝试次数过多，请检查或重新发送。');
});


test('malformed verification success never advances with an unusable capability', async () => {
  const api = new ApiClient('', () => null, () => {}, async () => new Response(JSON.stringify({ reset_token: '012345' })));
  await assert.rejects(verifyRecoveryCode(api, 'person@example.com', '012345'), e => e instanceof ApiError && e.code === 'INVALID_RESPONSE');
});
