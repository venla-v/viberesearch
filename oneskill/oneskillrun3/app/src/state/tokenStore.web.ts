// Web: browsers have no keychain; the token is kept in localStorage.
const KEY = 'liftlog.session';

export const tokenStore = {
  get: async () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)),
  set: async (token: string) => localStorage.setItem(KEY, token),
  clear: async () => localStorage.removeItem(KEY),
};
