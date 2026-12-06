import { ApiError, type ApiClient } from '../../api/client';
import type { SessionController } from '../../session/controller';

export function requestRecovery(api: ApiClient, email: string, language: 'en' | 'zh-CN') {
  return api.request('/auth/forgot-password', { method: 'POST', auth: false, body: { email: email.trim(), language } });
}

export async function verifyRecoveryCode(api: ApiClient, email: string, code: string): Promise<string> {
  const result = await api.request<{ reset_token?: unknown }>('/auth/verify-reset-code', {
    method: 'POST', auth: false, body: { email: email.trim(), code },
  });
  if (!result || typeof result.reset_token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(result.reset_token)) {
    throw new ApiError(502, 'INVALID_RESPONSE', '服务返回异常，请稍后重试。');
  }
  return result.reset_token;
}

export function submitReset(api: ApiClient, email: string, resetToken: string, newPassword: string) {
  return api.request('/auth/reset-password', { method: 'POST', auth: false, body: { email: email.trim(), reset_token: resetToken, new_password: newPassword } });
}

export async function resetPasswordAndClearSession(session: SessionController, email: string, resetToken: string, newPassword: string) {
  const affected = session.getSnapshot().user?.email.toLowerCase() === email.trim().toLowerCase()
    ? session.captureAuth() : null;
  await submitReset(session.api, email, resetToken, newPassword);
  // Reset revokes this JWT. Never clear a login made while the reset was pending.
  if (affected && session.isCurrent(affected)) await session.logout();
}
