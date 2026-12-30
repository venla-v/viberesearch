/** Web: browsers have no secure enclave; localStorage is the usual place for a bearer token. */
const KEY = 'gymlog.account';

export const tokenStorage = {
  get: async () => globalThis.localStorage?.getItem(KEY) ?? null,
  set: async (v: string) => globalThis.localStorage?.setItem(KEY, v),
  remove: async () => globalThis.localStorage?.removeItem(KEY),
};
