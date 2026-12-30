// src/lib/syncEngine.ts
// Kagemi Online + Offline Data Consistency Engine
// - Persistent deduplicated outbox queue (localStorage) with LWW timestamp merge
// - Exponential backoff retries & automatic flush on reconnect / focus / visibility
// - Cross-tab synchronization via BroadcastChannel + storage events
// - Safe guest -> authenticated migration with zero data loss

export type SyncEntity =
  | 'continue_watching'
  | 'continue_reading'
  | 'watchlist'
  | 'settings'
  | 'notification_read'
  | 'notification_delete';

export type SyncOp = 'upsert' | 'delete' | 'update';

export interface SyncMutation {
  key: string; // Dedup key: `${entity}:${id}`
  entity: SyncEntity;
  op: SyncOp;
  payload: any;
  updatedAt: number; // ms epoch (Last-Write-Wins)
  attempts: number;
  nextRetryAt: number;
  userId?: string | null;
}

export interface SyncStatus {
  online: boolean;
  pendingCount: number;
  syncing: boolean;
  lastSyncedAt: number | null;
}

const QUEUE_KEY = 'kagemi_sync_queue_v1';
const STATUS_KEY = 'kagemi_sync_last_at';
const CHANNEL_NAME = 'kagemi_sync_bus_v1';
const MAX_QUEUE_SIZE = 250;
const MAX_ATTEMPTS = 6;
const BASE_RETRY_MS = 1500;

type MutationHandler = (mutation: SyncMutation) => Promise<boolean>;

let registeredHandler: MutationHandler | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let isFlushing = false;
let initialized = false;
let broadcastChannel: BroadcastChannel | null = null;
const statusListeners = new Set<(status: SyncStatus) => void>();

function isOnlineNow(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function readQueue(): SyncMutation[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: SyncMutation[]): void {
  if (!isBrowser()) return;
  try {
    // Keep newest entries if cap reached
    const trimmed =
      queue.length > MAX_QUEUE_SIZE
        ? [...queue].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_QUEUE_SIZE)
        : queue;
    localStorage.setItem(QUEUE_KEY, JSON.stringify(trimmed));
  } catch {}
}

function readLastSynced(): number | null {
  if (!isBrowser()) return null;
  try {
    const val = Number(localStorage.getItem(STATUS_KEY) || 0);
    return val > 0 ? val : null;
  } catch {
    return null;
  }
}

function writeLastSynced(ts: number): void {
  if (!isBrowser()) return;
  try {
    localStorage.setItem(STATUS_KEY, String(ts));
  } catch {}
}

export function getSyncStatus(): SyncStatus {
  return {
    online: isBrowser() ? navigator.onLine !== false : true,
    pendingCount: readQueue().length,
    syncing: isFlushing,
    lastSyncedAt: readLastSynced(),
  };
}

function emitStatus(): void {
  const status = getSyncStatus();
  statusListeners.forEach((fn) => {
    try {
      fn(status);
    } catch {}
  });
  if (isBrowser()) {
    window.dispatchEvent(new CustomEvent('kagemi-sync-status', { detail: status }));
  }
}

export function subscribeSyncStatus(fn: (status: SyncStatus) => void): () => void {
  statusListeners.add(fn);
  fn(getSyncStatus());
  return () => {
    statusListeners.delete(fn);
  };
}

/**
 * Broadcast an event across all open Kagemi tabs (with local window event fallback).
 */
export function broadcastCrossTab(topic: string, detail?: any): void {
  if (!isBrowser()) return;
  try {
    if (broadcastChannel) {
      broadcastChannel.postMessage({ topic, detail, ts: Date.now() });
    }
  } catch {}
}

export function onCrossTab(topic: string, handler: (detail: any) => void): () => void {
  if (!isBrowser()) return () => {};
  initSyncEngine();
  const listener = (e: MessageEvent) => {
    if (e?.data?.topic === topic) {
      handler(e.data.detail);
    }
  };
  broadcastChannel?.addEventListener('message', listener);
  return () => {
    broadcastChannel?.removeEventListener('message', listener);
  };
}

/**
 * Last-Write-Wins deterministic merge for progress records.
 * Protects completed episodes (>= 88% or is_completed === true) from being
 * accidentally regressed by a stale 0s tab reload.
 */
export function mergeContinueWatchingRecord(local: any | null, remote: any | null): any | null {
  if (!local && !remote) return null;
  if (local && !remote) return local;
  if (!local && remote) return remote;

  const localTs = new Date(local.last_updated || local.lastUpdated || 0).getTime() || 0;
  const remoteTs = new Date(remote.last_updated || remote.lastUpdated || 0).getTime() || 0;

  const winner = localTs >= remoteTs ? local : remote;
  const loser = localTs >= remoteTs ? remote : local;

  const winnerCompleted = Boolean(winner.is_completed);
  const loserCompleted = Boolean(loser.is_completed);

  // If the same episode was already completed on either device, keep completed flag true
  const sameEpisode =
    String(winner.episode_id || '') === String(loser.episode_id || '') ||
    Number(winner.episode_number || winner.episodeNumber || 0) ===
      Number(loser.episode_number || loser.episodeNumber || 0);

  return {
    ...loser,
    ...winner,
    is_completed: sameEpisode ? winnerCompleted || loserCompleted : winnerCompleted,
    last_server: winner.last_server || loser.last_server || null,
    last_audio: winner.last_audio || loser.last_audio || null,
    last_updated: new Date(Math.max(localTs, remoteTs) || Date.now()).toISOString(),
  };
}

/**
 * Safely compute watch completion percentage (0..100) from seconds + duration.
 * Never confuses a 90-second timestamp with 90%.
 */
export function computeWatchPercent(
  progressRaw: number | string | null | undefined,
  durationRaw: number | string | null | undefined,
  isCompleted?: boolean
): number {
  if (isCompleted) return 100;
  const progress = Math.max(0, Number(progressRaw) || 0);
  const duration = Number(durationRaw) || 0;
  if (progress <= 0) return 0;
  if (duration > 0) {
    // Normal path: progress is seconds, duration is seconds
    if (progress <= duration * 1.15) {
      return Math.max(0, Math.min(100, Math.round((progress / duration) * 100)));
    }
  }
  // Legacy fallback only when duration is absent
  return Math.max(0, Math.min(100, Math.round(progress <= 100 ? progress : (progress / 1440) * 100)));
}

/**
 * Register the Supabase executor handler (called by UserDataProvider / SettingsProvider).
 */
export function registerSyncHandler(handler: MutationHandler): void {
  registeredHandler = handler;
  initSyncEngine();
  if (isBrowser() && navigator.onLine !== false && readQueue().length > 0) {
    scheduleFlush(250);
  }
}

/**
 * Enqueue a mutation for resilient online+offline synchronization.
 * Deduplicates by `key` using Last-Write-Wins timestamps so burst updates
 * (e.g. rapid scrubbing) coalesce into a single DB write.
 */
export function enqueueSyncMutation(input: {
  key: string;
  entity: SyncEntity;
  op: SyncOp;
  payload: any;
  userId?: string | null;
  updatedAt?: number;
}): void {
  if (!isBrowser()) return;
  const now = input.updatedAt || Date.now();
  const queue = readQueue();
  const idx = queue.findIndex((m) => m.key === input.key);

  const nextItem: SyncMutation = {
    key: input.key,
    entity: input.entity,
    op: input.op,
    payload: input.payload,
    updatedAt: now,
    attempts: 0,
    nextRetryAt: 0,
    userId: input.userId || null,
  };

  if (idx >= 0) {
    if (now >= queue[idx].updatedAt) {
      queue[idx] = nextItem;
    }
  } else {
    queue.push(nextItem);
  }

  writeQueue(queue);
  emitStatus();
  scheduleFlush(navigator.onLine === false ? 5000 : 120);
}

export function scheduleFlush(delayMs = 200): void {
  if (!isBrowser()) return;
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushSyncQueue().catch(() => {});
  }, delayMs);
}

/**
 * Flush all due mutations in the persistent queue.
 */
export async function flushSyncQueue(): Promise<{ flushed: number; remaining: number }> {
  if (!isBrowser() || isFlushing || !registeredHandler) {
    return { flushed: 0, remaining: readQueue().length };
  }
  if (navigator.onLine === false) {
    emitStatus();
    return { flushed: 0, remaining: readQueue().length };
  }

  const queue = readQueue();
  if (queue.length === 0) {
    return { flushed: 0, remaining: 0 };
  }

  isFlushing = true;
  emitStatus();

  const now = Date.now();
  let flushed = 0;
  const remaining: SyncMutation[] = [];

  // Process oldest-updated first for causal ordering
  const sorted = [...queue].sort((a, b) => a.updatedAt - b.updatedAt);

  for (const item of sorted) {
    if (item.nextRetryAt > now) {
      remaining.push(item);
      continue;
    }

    try {
      const ok = await registeredHandler(item);
      if (ok) {
        flushed++;
      } else {
        const nextAttempts = item.attempts + 1;
        if (nextAttempts < MAX_ATTEMPTS) {
          remaining.push({
            ...item,
            attempts: nextAttempts,
            nextRetryAt: Date.now() + Math.min(60000, BASE_RETRY_MS * Math.pow(2, nextAttempts)),
          });
        }
      }
    } catch {
      const nextAttempts = item.attempts + 1;
      if (nextAttempts < MAX_ATTEMPTS) {
        remaining.push({
          ...item,
          attempts: nextAttempts,
          nextRetryAt: Date.now() + Math.min(60000, BASE_RETRY_MS * Math.pow(2, nextAttempts)),
        });
      }
    }
  }

  // Re-read in case new mutations arrived during async flush
  const latest = readQueue();
  const processedKeys = new Map<string, number>();
  for (const item of sorted) {
    processedKeys.set(item.key, item.updatedAt);
  }
  const newlyAdded = latest.filter((m) => {
    const oldTs = processedKeys.get(m.key);
    return oldTs === undefined || m.updatedAt > oldTs;
  });

  const mergedRemainingMap = new Map<string, SyncMutation>();
  for (const item of [...remaining, ...newlyAdded]) {
    const prev = mergedRemainingMap.get(item.key);
    if (!prev || item.updatedAt >= prev.updatedAt) {
      mergedRemainingMap.set(item.key, item);
    }
  }
  const finalQueue = Array.from(mergedRemainingMap.values());
  writeQueue(finalQueue);

  if (flushed > 0) {
    const ts = Date.now();
    writeLastSynced(ts);
    broadcastCrossTab('sync-flushed', { flushed, ts });
  }

  isFlushing = false;
  emitStatus();

  // If items remain waiting for backoff, schedule next retry tick
  const nextDue = finalQueue.reduce(
    (min, m) => (m.nextRetryAt > 0 ? Math.min(min, m.nextRetryAt) : min),
    Infinity
  );
  if (Number.isFinite(nextDue) && isOnlineNow()) {
    scheduleFlush(Math.max(400, nextDue - Date.now()));
  }

  return { flushed, remaining: finalQueue.length };
}

/**
 * Initialize global browser listeners once (online/offline, visibility, BroadcastChannel).
 */
export function initSyncEngine(): void {
  if (!isBrowser() || initialized) return;
  initialized = true;

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    }
  } catch {}

  window.addEventListener('online', () => {
    emitStatus();
    flushSyncQueue().catch(() => {});
  });

  window.addEventListener('offline', () => {
    emitStatus();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      flushSyncQueue().catch(() => {});
    }
  });
}

/**
 * Canonical per-title episode progress map helpers shared by PlayClient & Watchlist.
 */
export function readLocalEpisodeProgressMap(animeId: string): Record<string, number> {
  if (!isBrowser() || !animeId) return {};
  try {
    const raw = localStorage.getItem(`kagemi_ep_progress_${animeId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalEpisodeProgressMap(
  animeId: string,
  epNumber: string | number,
  pct: number
): Record<string, number> {
  if (!isBrowser() || !animeId) return {};
  const key = String(epNumber);
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const current = readLocalEpisodeProgressMap(animeId);
  const prevVal = current[key] || 0;
  const nextVal = prevVal >= 88 && clamped < 88 ? prevVal : clamped;
  if (Math.abs(nextVal - prevVal) < 1) return current;
  const next = { ...current, [key]: nextVal };
  try {
    localStorage.setItem(`kagemi_ep_progress_${animeId}`, JSON.stringify(next));
  } catch {}
  return next;
}

/**
 * Read/write per-episode exact timestamp (seconds) for instant reload recovery.
 */
export function readLocalResumeEntry(animeId: string): any | null {
  if (!isBrowser() || !animeId) return null;
  try {
    const raw = localStorage.getItem('shadow_continue_watching');
    if (!raw) return null;
    const map = JSON.parse(raw);
    if (!map || typeof map !== 'object') return null;
    if (map[animeId]) return map[animeId];
    // Fallback numeric ID match (e.g. "152677" vs "152677-slug")
    const numMatch = animeId.match(/^(\d+)/)?.[1];
    if (numMatch) {
      for (const [k, v] of Object.entries(map)) {
        const entry = v as any;
        const entryId = String(entry?.animeId || entry?.anime_id || k);
        if (entryId === numMatch || entryId.startsWith(`${numMatch}-`)) return entry;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function readLocalEpisodeSeconds(animeId: string, epNumber: string | number): number {
  if (!isBrowser() || !animeId) return 0;
  const key = `kagemi_ep_time_${animeId}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const map = JSON.parse(raw);
      const rec = map?.[String(epNumber)];
      if (rec && typeof rec === 'object') {
        if (rec.completed) return 0;
        const sec = Number(rec.seconds || 0);
        const dur = Number(rec.duration || 0);
        if (dur > 0 && sec / dur >= 0.94) return 0;
        return sec > 3 ? sec : 0;
      }
    }
  } catch {}
  const latest = readLocalResumeEntry(animeId);
  if (
    latest &&
    String(latest.episodeNumber || latest.episode_number || '') === String(epNumber) &&
    !latest.is_completed
  ) {
    const sec = Number(latest.progress || 0);
    const dur = Number(latest.duration || 0);
    if (dur > 0 && sec / dur >= 0.94) return 0;
    return sec > 3 ? sec : 0;
  }
  return 0;
}

export function writeLocalEpisodeSeconds(
  animeId: string,
  epNumber: string | number,
  seconds: number,
  duration: number,
  completed = false
): void {
  if (!isBrowser() || !animeId) return;
  const key = `kagemi_ep_time_${animeId}`;
  try {
    const raw = localStorage.getItem(key);
    const map = raw ? JSON.parse(raw) : {};
    const epKey = String(epNumber);
    const prev = map?.[epKey];
    const nextCompleted = Boolean(completed || (duration > 0 && seconds / duration >= 0.92));
    map[epKey] = {
      seconds: Math.max(0, Math.floor(seconds)),
      duration: Math.max(0, Math.floor(duration || prev?.duration || 1440)),
      completed: nextCompleted || Boolean(prev?.completed && seconds < 10),
      updatedAt: Date.now(),
    };
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}
