import { ApiError } from '../../api/client';

interface GoogleNative {
  configure(params: { webClientId: string; offlineAccess: boolean; autoSelectOnSignIn: boolean }): unknown;
  checkPlayServices(): Promise<boolean | void>;
  presentExplicitSignIn(): Promise<{ type: string; data?: { idToken?: string | null } | null }>;
}
export function googleFailure(error: unknown): ApiError | null {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  if (code === 'SIGN_IN_CANCELLED') return null;
  if (error instanceof ApiError) return error;
  const message = code === 'PLAY_SERVICES_NOT_AVAILABLE' ? '请安装或更新 Google Play 服务后重试。'
    : code === 'DEVELOPER_ERROR' ? 'Google 登录配置有误，请联系管理员。'
    : code === 'IN_PROGRESS' ? 'Google 登录正在处理中，请稍候。' : 'Google 登录未能完成，请重试。';
  return new ApiError(0, 'GOOGLE_NATIVE_FAILED', message);
}
export async function chooseGoogleToken(native: GoogleNative, webClientId: string): Promise<string | null> {
  if (!webClientId.trim()) throw new ApiError(0, 'GOOGLE_NOT_CONFIGURED', 'Google 登录尚未配置。');
  try {
    await native.configure({ webClientId, offlineAccess: false, autoSelectOnSignIn: false });
    if (await native.checkPlayServices() === false) throw new ApiError(0, 'GOOGLE_PLAY_UNAVAILABLE', '请安装或更新 Google Play 服务后重试。');
    const result = await native.presentExplicitSignIn();
    if (result.type === 'cancelled') return null;
    const token = result.type === 'success' ? result.data?.idToken : null;
    if (!token) throw new ApiError(0, 'GOOGLE_TOKEN_MISSING', 'Google 登录未能完成，请重试。');
    return token;
  } catch (error) {
    const failure = googleFailure(error);
    if (failure) throw failure;
    return null;
  }
}
