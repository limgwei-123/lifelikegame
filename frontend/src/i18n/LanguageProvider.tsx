import { useEffect, useLayoutEffect, useRef, useState, type PropsWithChildren } from 'react';
import { ActivityIndicator, AppState, Platform, View } from 'react-native';
import { getLocales } from 'expo-localization';
import { languageState, useLocale } from './store';
import { languageStorage } from './storage';
import { useSession } from '../session/SessionProvider';

function detectDevice() { languageState.setDeviceLanguage(getLocales()[0]?.languageTag || 'en'); }
export function LanguageProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false), state = useLocale();
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let live = true; detectDevice();
    void languageState.restore(languageStorage.read).then(() => { if (live) setReady(true); });
    const resume = AppState.addEventListener('change', value => { if (value === 'active') detectDevice(); });
    if (Platform.OS === 'web') window.addEventListener('languagechange', detectDevice);
    return () => { live = false; resume.remove(); if (Platform.OS === 'web') window.removeEventListener('languagechange', detectDevice); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    writes.current = writes.current.catch(() => {}).then(() => languageStorage.write(JSON.stringify(state.preference))).catch(() => {});
  }, [ready, state.preference]);
  useEffect(() => {
    if (Platform.OS === 'web') document.documentElement.lang = state.locale;
  }, [state.locale]);
  return ready ? children : <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator /></View>;
}
export function SessionLanguage() {
  const { user } = useSession();
  useLayoutEffect(() => { if (user) languageState.setPreference(user.language || 'system'); }, [user?.id, user?.language]);
  return null;
}
