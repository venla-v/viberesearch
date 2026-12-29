import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import type { SyncEngine } from '@gym/core';
import { ApiError, type ApiClient } from './api';
import { reportError } from './errorReporting';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'signedOut';

export interface SyncState {
  status: SyncStatus;
  lastSyncAt: number | null;
}

const DEBOUNCE_MS = 4000;
const INTERVAL_MS = 5 * 60 * 1000;

/**
 * Background sync scheduling (NFR-12): after local writes (debounced), on start, when the device
 * comes back online, when the app returns to the foreground, and every few minutes while open.
 * Nothing runs while offline or signed out, keeping battery and data use low (NFR-11).
 */
export class SyncManager {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private online = true;
  private cleanup: (() => void)[] = [];
  private listeners = new Set<(s: SyncState) => void>();
  private onPulled: () => void = () => undefined;
  state: SyncState;

  constructor(
    private readonly api: ApiClient,
    private readonly engine: SyncEngine,
    lastSyncAt: number | null,
  ) {
    this.state = { status: api.signedIn ? 'idle' : 'signedOut', lastSyncAt };
  }

  subscribe(l: (s: SyncState) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private set(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  start(onPulled: () => void): void {
    this.onPulled = onPulled;
    this.cleanup.push(
      this.api.onChange((signedIn) => {
        this.set({ status: signedIn ? 'idle' : 'signedOut' });
        if (signedIn) void this.syncNow();
      }),
    );
    this.cleanup.push(
      NetInfo.addEventListener((s) => {
        const was = this.online;
        this.online = s.isConnected !== false;
        if (!was && this.online) void this.syncNow();
      }),
    );
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void this.syncNow());
    this.cleanup.push(() => sub.remove());
    const interval = setInterval(() => AppState.currentState === 'active' && void this.syncNow(), INTERVAL_MS);
    this.cleanup.push(() => clearInterval(interval));
    void this.syncNow();
  }

  stop(): void {
    this.cleanup.forEach((c) => c());
    this.cleanup = [];
    if (this.timer) clearTimeout(this.timer);
  }

  schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), DEBOUNCE_MS);
  }

  async syncNow(): Promise<void> {
    if (!this.api.signedIn) return;
    if (!this.online) return this.set({ status: 'offline' });
    this.set({ status: 'syncing' });
    try {
      const r = await this.engine.sync();
      this.set({ status: 'idle', lastSyncAt: Date.now() });
      if (r.pulled > 0 || r.conflicts > 0) this.onPulled();
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) this.set({ status: 'offline' });
      else if (e instanceof ApiError && e.status === 401) this.set({ status: 'signedOut' });
      else {
        this.set({ status: 'error' });
        reportError(e);
      }
    }
  }
}
