// Web key-value storage backed by IndexedDB (no 5 MB localStorage limit, so
// years of history fit). Each write is a committed IndexedDB transaction, so
// data survives closing the tab or a browser crash (NFR-13).

const DB_NAME = 'liftlog';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE, mode, { durability: 'strict' } as IDBTransactionOptions);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export async function getItem(key: string): Promise<string | null> {
  const v = await run<string>('readonly', (s) => s.get(key) as IDBRequest<string>);
  return typeof v === 'string' ? v : null;
}

export async function setItem(key: string, value: string): Promise<void> {
  await run('readwrite', (s) => {
    s.put(value, key);
  });
}

export async function removeItem(key: string): Promise<void> {
  await run('readwrite', (s) => {
    s.delete(key);
  });
}

/**
 * Synchronous write for small, critical values (the in-progress workout).
 * IndexedDB writes are asynchronous, so a change made just before the tab is
 * closed could otherwise be lost. localStorage writes complete immediately.
 */
export function setItemSync(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* quota or privacy mode: the IndexedDB copy still exists */
  }
}

export function getItemSync(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
