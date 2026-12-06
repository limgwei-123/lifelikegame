import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { ApiError } from '../../api/client';
import { chooseGoogleToken, googleFailure } from './googleFlow';

const clientId = () => {
  const value = Constants.expoConfig?.extra?.googleWebClientId;
  return typeof value === 'string' ? value.trim() : '';
};
export function googleAvailability(): string | null {
  if (Platform.OS !== 'android') return '请在 Android 安装版中使用 Google 登录。';
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return '请安装新版 APK，Expo Go 不支持 Google 登录。';
  return clientId() ? null : 'Google 登录尚未配置。';
}
export async function requestGoogleToken(): Promise<string | null> {
  const unavailable = googleAvailability();
  if (unavailable) throw new ApiError(0, 'GOOGLE_UNAVAILABLE', unavailable);
  try {
    // Lazy load so an old binary or Expo Go cannot break ordinary email login.
    const { GoogleOneTapSignIn } = await import('react-native-nitro-google-signin');
    return await chooseGoogleToken(GoogleOneTapSignIn, clientId());
  } catch (error) {
    const failure = googleFailure(error);
    if (failure) throw failure;
    return null;
  }
}
