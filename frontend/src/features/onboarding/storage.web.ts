import type { GuideStore } from './controller';
export const guideStore: GuideStore = {
  async read(key) { return typeof window === 'undefined' ? null : window.localStorage.getItem(key); },
  async write(key, value) { if (typeof window === 'undefined') throw Error('Browser storage unavailable'); window.localStorage.setItem(key, value); },
};
