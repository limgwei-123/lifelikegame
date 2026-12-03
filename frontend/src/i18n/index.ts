import { en } from './en';
import { getLocale } from './store';
export { useLocale, getLocale } from './store';

// Translate app-owned keys once. Parameters are opaque user content, never keys.
export function t(source: string, params: unknown[] = []): string {
  const template = getLocale() === 'en' && Object.hasOwn(en, source) ? en[source] : source;
  return template.replace(/\{(\d+)\}/g, (_, index) => String(params[Number(index)] ?? ''));
}
