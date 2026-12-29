import type { LocalStore } from '../db/store';
import { MAX_PUSH, type SyncRequest, type SyncResponse } from './protocol';

export type SyncTransport = (request: SyncRequest) => Promise<SyncResponse>;

export interface SyncResult {
  pushed: number;
  pulled: number;
  conflicts: number;
}

/**
 * Client side of the sync protocol. Push dirty rows, then pull everything newer than the cursor,
 * page by page. Network calls happen outside the store's write lock, so the user can keep logging
 * sets while a sync runs; edits made meanwhile stay dirty and go out in the next round.
 */
export class SyncEngine {
  private running: Promise<SyncResult> | null = null;

  constructor(
    private readonly store: LocalStore,
    private readonly transport: SyncTransport,
  ) {}

  /** Runs one sync; concurrent calls share the same run. */
  sync(): Promise<SyncResult> {
    if (!this.running) {
      this.running = this.run().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private async run(): Promise<SyncResult> {
    const deviceId = (await this.store.getMeta('deviceId')) ?? 'unknown';
    const result: SyncResult = { pushed: 0, pulled: 0, conflicts: 0 };
    for (let round = 0; round < 1000; round++) {
      const cursor = Number((await this.store.getMeta('syncCursor')) ?? '0');
      const dirty = await this.store.getDirtyChanges(MAX_PUSH);
      const response = await this.transport({
        deviceId,
        cursor,
        changes: dirty.map(({ localUpdatedAt: _l, ...c }) => c),
      });
      const pushedAt = new Map(dirty.map((d) => [`${d.type}:${d.id}`, d.localUpdatedAt]));
      await this.store.write(async () => {
        for (const a of response.accepted) {
          await this.store.markPushed(a.type, a.id, pushedAt.get(`${a.type}:${a.id}`) ?? -1, a.version);
        }
        for (const r of response.rejected) {
          await this.store.applyRemote(r.record, { force: true, ifLocalUpdatedAt: pushedAt.get(`${r.type}:${r.id}`) });
        }
        for (const change of response.changes) await this.store.applyRemote(change);
        await this.store.setMeta('syncCursor', String(response.cursor));
        await this.store.setMeta('lastSyncAt', String(Date.now()));
      });
      if (response.resync) {
        await this.store.markAllDirty();
        continue;
      }
      result.pushed += response.accepted.length;
      result.conflicts += response.rejected.length;
      result.pulled += response.changes.length;
      const progressed = response.accepted.length + response.rejected.length > 0;
      if (!response.hasMore && !(dirty.length === MAX_PUSH && progressed)) break;
    }
    return result;
  }
}
