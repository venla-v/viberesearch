/** Collision-resistant id generator that works on every JS runtime (Hermes, browsers, Node). */
let counter = 0;
export function newId(): string {
  counter = (counter + 1) % 1679616;
  const rand = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${Date.now().toString(36)}-${counter.toString(36)}-${rand}`;
}
