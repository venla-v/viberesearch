// ID generation. Uses crypto.randomUUID where available (web, Node, Hermes
// with expo-crypto polyfill registered in platform/), with a fallback.

let generator: () => string = defaultGenerator;

function defaultGenerator(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // RFC4122-ish fallback; not security sensitive (record ids only).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function setIdGenerator(fn: () => string): void {
  generator = fn;
}

export function newId(): string {
  return generator();
}
