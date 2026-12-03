import { useSyncExternalStore } from 'react';
import { isLanguagePreference, resolveLocale, type LanguagePreference } from './model';

let deviceLanguage = '', revision = 0;
let state = { preference: 'system' as LanguagePreference, locale: resolveLocale('system', deviceLanguage) };
const listeners = new Set<() => void>();
const publish = (preference: LanguagePreference) => {
  revision++;
  const locale = resolveLocale(preference, deviceLanguage);
  if (state.preference === preference && state.locale === locale) return;
  state = { preference, locale }; listeners.forEach(listener => listener());
};
export const languageState = {
  getSnapshot: () => state,
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  setPreference: (preference: LanguagePreference) => publish(preference),
  setDeviceLanguage: (language: string) => { deviceLanguage = language; publish(state.preference); },
  async restore(read: () => Promise<string | null>) {
    const before = revision;
    let value: unknown;
    try { value = JSON.parse(await read() || 'null'); } catch { value = null; }
    if (revision === before) publish(isLanguagePreference(value) ? value : 'system');
  },
};
export const getLocale = () => state.locale;
export const useLocale = () => useSyncExternalStore(languageState.subscribe, languageState.getSnapshot, languageState.getSnapshot);
