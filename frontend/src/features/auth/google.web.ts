import { ApiError } from '../../api/client';
export function googleAvailability(): string | null { return '请在 Android 安装版中使用 Google 登录。'; }
export async function requestGoogleToken(): Promise<string | null> {
  throw new ApiError(0, 'GOOGLE_NATIVE_REQUIRED', googleAvailability()!);
}
