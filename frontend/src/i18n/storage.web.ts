export const languageStorage = {
  async read() { return typeof window === 'undefined' ? null : window.localStorage.getItem('lifelikegame_language_v1'); },
  async write(value: string) { window.localStorage.setItem('lifelikegame_language_v1', value); },
};
