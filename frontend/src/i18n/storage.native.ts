import * as SecureStore from 'expo-secure-store';
export const languageStorage = {
  read: () => SecureStore.getItemAsync('lifelikegame_language_v1'),
  write: (value: string) => SecureStore.setItemAsync('lifelikegame_language_v1', value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
};
