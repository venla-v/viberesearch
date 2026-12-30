// Random enough for per-user records; avoids depending on crypto.randomUUID, which some RN runtimes lack.
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
