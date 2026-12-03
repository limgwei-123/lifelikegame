import * as SecureStore from 'expo-secure-store';
import type { GuideStore } from './controller';
export const guideStore: GuideStore = {
  read: key => SecureStore.getItemAsync(key),
  write: (key, value) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};
