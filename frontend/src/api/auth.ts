import { ApiClient, ApiError, type AuthContext } from './client';

export interface AuthMethods { password_enabled: boolean; google_linked: boolean; google_avatar_url?: string | null }
export function safeGoogleAvatar(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 2048 || /\s|[\x00-\x1f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443')
      && (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com')) ? value : null;
  } catch { return null; }
}
export async function getAuthMethods(api: ApiClient, context: AuthContext, signal?: AbortSignal): Promise<AuthMethods> {
  const value = await api.request<unknown>('/auth/methods', { context, signal });
  if (!value || typeof value !== 'object' || !('password_enabled' in value) || !('google_linked' in value)
      || typeof value.password_enabled !== 'boolean' || typeof value.google_linked !== 'boolean') {
    throw new ApiError(502, 'INVALID_RESPONSE', '无法读取登录方式，请重试。');
  }
  return { password_enabled: value.password_enabled, google_linked: value.google_linked,
    google_avatar_url: value.google_linked && 'google_avatar_url' in value ? safeGoogleAvatar(value.google_avatar_url) : null };
}
export async function linkGoogle(api: ApiClient, context: AuthContext, idToken: string, signal?: AbortSignal) {
  await api.request('/auth/google/link', { method: 'POST', context, signal,
    body: { id_token: idToken } });
}
export async function unlinkGoogle(api: ApiClient, context: AuthContext, signal?: AbortSignal) {
  await api.request('/auth/google/link', { method: 'DELETE', context, signal });
}

export async function linkGoogleFromChooser(api: ApiClient, context: AuthContext,
  isCurrent: () => boolean, chooseToken: () => Promise<string | null>, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted || !isCurrent()) return false;
  const token = await chooseToken();
  if (!token || signal?.aborted || !isCurrent()) return false;
  await linkGoogle(api, context, token, signal);
  return !signal?.aborted && isCurrent();
}
