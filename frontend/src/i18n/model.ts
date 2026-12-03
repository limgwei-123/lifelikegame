export type Locale = 'en' | 'zh-CN';
export type LanguagePreference = 'system' | Locale;
export const isLanguagePreference = (value: unknown): value is LanguagePreference => value === 'system' || value === 'en' || value === 'zh-CN';
export function resolveLocale(preference: LanguagePreference, primaryDeviceLanguage?: string): Locale {
  if (preference !== 'system') return preference;
  return /^zh(?:[-_]|$)/i.test(primaryDeviceLanguage || '') ? 'zh-CN' : 'en';
}
