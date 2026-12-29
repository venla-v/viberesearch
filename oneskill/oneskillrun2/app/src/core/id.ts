/** Pluggable id generator so core logic stays platform-independent and testable. */
let generator: () => string = () => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // RFC4122-ish fallback (not cryptographic; ids only need to be unique).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
};

export function newId(): string {
  return generator();
}

export function setIdGenerator(fn: () => string): void {
  generator = fn;
}
