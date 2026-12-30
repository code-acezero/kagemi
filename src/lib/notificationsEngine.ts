// src/lib/notificationsEngine.ts
// Kagemi Upgraded Notifications Engine
// - Persistent guest inbox (localStorage) + cross-tab broadcast sync
// - Smart toast deduplication with cooldown window (prevents burst spam)
// - Offline-resilient notification mutations queued through syncEngine
// - Category classification (episodes, social, rewards, system)

import { broadcastCrossTab, enqueueSyncMutation } from '@/lib/syncEngine';

export type NotificationCategory = 'all' | 'unread' | 'episodes' | 'social' | 'rewards';

export interface UnifiedNotification {
  id: string;
  user_id: string;
  actor_id?: string;
  type?: string;
  entity_id?: string;
  content?: string;
  image_url?: string;
  link?: string;
  is_read: boolean;
  created_at: string;
}

const GUEST_INBOX_KEY = 'kagemi_guest_notifications_v1';
const MAX_GUEST_NOTIFICATIONS = 60;
const TOAST_DEDUP_WINDOW_MS = 2800;

const recentToasts = new Map<string, number>();

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function classifyNotification(item: UnifiedNotification): NotificationCategory {
  const t = String(item.type || '').toLowerCase();
  if (
    t === 'anime_update' ||
    t === 'manga_update' ||
    t === 'episode_alert' ||
    t === 'donghua_update'
  ) {
    return 'episodes';
  }
  if (
    t === 'reply' ||
    t === 'mention' ||
    t === 'unread_message' ||
    t === 'follow' ||
    t === 'like' ||
    t === 'clan_invite'
  ) {
    return 'social';
  }
  if (t === 'guild_gift' || t === 'reward' || item.link?.startsWith('#claim:') || item.link === '#claimed') {
    return 'rewards';
  }
  return 'all';
}

export function readGuestNotifications(): UnifiedNotification[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(GUEST_INBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeGuestNotifications(list: UnifiedNotification[]): void {
  if (!isBrowser()) return;
  try {
    const dedup = new Map<string, UnifiedNotification>();
    for (const n of list) {
      if (!n?.id) continue;
      if (!dedup.has(n.id)) dedup.set(n.id, n);
    }
    const sorted = Array.from(dedup.values())
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, MAX_GUEST_NOTIFICATIONS);
    localStorage.setItem(GUEST_INBOX_KEY, JSON.stringify(sorted));
    broadcastCrossTab('notifications-updated', { ts: Date.now() });
  } catch {}
}

export function addGuestNotifications(items: UnifiedNotification[]): UnifiedNotification[] {
  if (!items.length) return readGuestNotifications();
  const current = readGuestNotifications();
  const merged = [...items, ...current];
  writeGuestNotifications(merged);
  return readGuestNotifications();
}

export function markNotificationReadOffline(userId: string | null | undefined, id: string): void {
  if (!userId) {
    const next = readGuestNotifications().map((n) => (n.id === id ? { ...n, is_read: true } : n));
    writeGuestNotifications(next);
    return;
  }
  enqueueSyncMutation({
    key: `notification_read:${id}`,
    entity: 'notification_read',
    op: 'update',
    userId,
    payload: { id, user_id: userId, is_read: true },
  });
}

export function markAllNotificationsReadOffline(
  userId: string | null | undefined,
  ids: string[]
): void {
  if (!userId) {
    const next = readGuestNotifications().map((n) => ({ ...n, is_read: true }));
    writeGuestNotifications(next);
    return;
  }
  for (const id of ids) {
    enqueueSyncMutation({
      key: `notification_read:${id}`,
      entity: 'notification_read',
      op: 'update',
      userId,
      payload: { id, user_id: userId, is_read: true },
    });
  }
}

export function deleteNotificationOffline(userId: string | null | undefined, id: string): void {
  if (!userId) {
    const next = readGuestNotifications().filter((n) => n.id !== id);
    writeGuestNotifications(next);
    return;
  }
  enqueueSyncMutation({
    key: `notification_delete:${id}`,
    entity: 'notification_delete',
    op: 'delete',
    userId,
    payload: { id, user_id: userId },
  });
}

/**
 * Emit a deduplicated toast into the Dynamic Whisper Island.
 * Identical (type + message) events within 2.8s are coalesced cleanly.
 */
export function emitToast(input: {
  title?: string;
  message: string;
  type?: 'success' | 'error' | 'warning' | 'system' | 'info' | 'telepathy';
  link?: string;
  duration?: number;
  force?: boolean;
}): void {
  if (!isBrowser()) return;
  const type = input.type || 'system';
  const message = String(input.message || '').trim();
  const title = input.title || 'Notice';
  if (!message && !title) return;

  const dedupKey = `${type}:${message.toLowerCase()}`;
  const now = Date.now();
  if (!input.force) {
    const prevTs = recentToasts.get(dedupKey);
    if (prevTs && now - prevTs < TOAST_DEDUP_WINDOW_MS) {
      return;
    }
  }
  recentToasts.set(dedupKey, now);

  // Prune old entries
  if (recentToasts.size > 60) {
    for (const [k, ts] of recentToasts.entries()) {
      if (now - ts > TOAST_DEDUP_WINDOW_MS * 4) recentToasts.delete(k);
    }
  }

  window.dispatchEvent(
    new CustomEvent('shadow-whisper', {
      detail: {
        id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        title,
        message,
        link: input.link,
        duration: input.duration,
      },
    })
  );
}

/**
 * Safely trigger a native browser Notification when enabled & permitted.
 */
export function sendBrowserPush(opts: {
  title: string;
  body: string;
  link?: string;
  icon?: string;
  enabled?: boolean;
}): void {
  if (!isBrowser() || opts.enabled === false) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const notif = new window.Notification(opts.title, {
      body: opts.body,
      icon: opts.icon || '/icon.png',
    });
    notif.onclick = () => {
      window.focus();
      if (opts.link) window.location.href = opts.link;
    };
  } catch {}
}
