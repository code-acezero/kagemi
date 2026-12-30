"use client";

import React, { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { toast } from '@/lib/toast';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { formatDistanceToNow } from 'date-fns';
import { useRouter } from 'next/navigation';
import { useSettings } from '@/hooks/useSettings';
import { cn } from '@/lib/utils';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import {
  addGuestNotifications,
  classifyNotification,
  deleteNotificationOffline,
  emitToast,
  markAllNotificationsReadOffline,
  markNotificationReadOffline,
  NotificationCategory,
  readGuestNotifications,
  sendBrowserPush,
  writeGuestNotifications,
} from '@/lib/notificationsEngine';
import { onCrossTab } from '@/lib/syncEngine';

export interface NotificationItem {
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

export interface NotificationsProps {
  buttonClassName?: string;
  bellSize?: number;
  unboxed?: boolean;
}

export default function Notifications({ buttonClassName, bellSize = 20, unboxed = false }: NotificationsProps = {}) {
  const { user } = useAuth();
  const { settings } = useSettings();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [tempNotifications, setTempNotifications] = useState<NotificationItem[]>([]);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const handleClaimGift = async (item: NotificationItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user || !item.link?.startsWith('#claim:') || claimingId) return;
    setClaimingId(item.id);
    
    try {
      const rawPayload = item.link.replace('#claim:', '');
      const payload = JSON.parse(rawPayload);
      const { coins, frame_id, title } = payload;
      
      const { data: prof } = await supabase.from('profiles').select('coins, purchased_frames, unlocked_titles').eq('id', user.id).single();
      
      const updates: any = {};
      if (coins && typeof coins === 'number') {
        updates.coins = (prof?.coins || 0) + coins;
      }
      if (frame_id && frame_id !== 'none') {
        const currentFrames = Array.isArray(prof?.purchased_frames) ? prof.purchased_frames : ['none'];
        if (!currentFrames.includes(frame_id)) {
          updates.purchased_frames = [...currentFrames, frame_id];
        }
        updates.frame_id = frame_id;
      }
      if (title && typeof title === 'string') {
        const currentTitles = Array.isArray(prof?.unlocked_titles) ? prof.unlocked_titles : [];
        if (!currentTitles.includes(title)) {
          updates.unlocked_titles = [...currentTitles, title];
        }
        updates.equipped_title = title;
        updates.title = title;
      }
      
      if (Object.keys(updates).length > 0) {
        await supabase.from('profiles').update(updates).eq('id', user.id);
      }
      
      await supabase.from('notifications').update({ link: '#claimed', is_read: true }).eq('id', item.id);
      
      setNotifications(prev => prev.map(n => n.id === item.id ? { ...n, link: '#claimed', is_read: true } : n));
      setTempNotifications(prev => prev.map(n => n.id === item.id ? { ...n, link: '#claimed', is_read: true } : n));
      
      if (updates.frame_id) {
        localStorage.setItem(`shadow_active_frame_${user.id}`, updates.frame_id);
        window.dispatchEvent(new CustomEvent('shadow-frame-updated', { detail: { frameId: updates.frame_id } }));
      }
      
      const parts = [];
      if (coins) parts.push(`${coins.toLocaleString()} Coins`);
      if (title) parts.push(`"${title}" Title`);
      if (frame_id) parts.push(`Profile Frame`);
      
      toast.success(`Claimed: ${parts.join(' + ')}!`);
    } catch (err: any) {
      console.error('Failed to claim reward:', err);
      toast.error('Failed to claim reward: ' + (err.message || 'Unknown error'));
    } finally {
      setClaimingId(null);
    }
  };
  const [loading, setLoading] = useState(false);

  // Dismiss on outside click without blocking user interactions on other options
  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };

    const timer = setTimeout(() => {
      document.addEventListener('pointerdown', handleOutsideClick);
    }, 10);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', handleOutsideClick);
    };
  }, [isOpen]);

  // Listen for custom temp notification events
  useEffect(() => {
    const handleAddTemp = (e: any) => {
      setTempNotifications(prev => [e.detail, ...prev]);
    };
    const handleClearTemp = () => {
      setTempNotifications(prev => prev.filter(n => n.type !== 'unread_message'));
    };
    
    window.addEventListener('add_temp_notification', handleAddTemp);
    window.addEventListener('clear_temp_notifications', handleClearTemp);
    
    return () => {
      window.removeEventListener('add_temp_notification', handleAddTemp);
      window.removeEventListener('clear_temp_notifications', handleClearTemp);
    };
  }, []);

  // 1. Fetch real notifications (Supabase for signed-in users, persistent inbox for guests)
  const fetchNotifications = useCallback(async () => {
    if (!user || !supabase) {
      setNotifications(readGuestNotifications());
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      setNotifications(data || []);
    } catch (err) {
      console.error('Error fetching notifications:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Combine real and temp notifications cleanly with ID deduplication
  const allNotifications = (() => {
    const map = new Map<string, NotificationItem>();
    for (const item of [...tempNotifications, ...notifications]) {
      if (!item?.id) continue;
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  })();

  // Cross-tab notification sync
  useEffect(() => {
    const unsub = onCrossTab('notifications-updated', () => {
      fetchNotifications();
    });
    return () => unsub();
  }, [fetchNotifications]);

  // 2. Realtime listener, background Oracle check & initial load
  useEffect(() => {
    if (!user || !supabase) {
      setNotifications(readGuestNotifications());
      return;
    }

    fetchNotifications();

    // Trigger background library check at most once every 10 minutes per session
    try {
      const lastChecked = sessionStorage.getItem('oracle_checked_timestamp');
      const now = Date.now();
      if (!lastChecked || now - Number(lastChecked) > 10 * 60 * 1000) {
        sessionStorage.setItem('oracle_checked_timestamp', String(now));
        fetch('/api/oracle').catch(() => {});
      }
    } catch {}

    const channelName = `realtime-notifications-${user.id}-${Math.random().toString(36).substring(2, 9)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload: any) => {
          fetchNotifications();
          if (payload.eventType === 'INSERT' && payload.new) {
            const notifType = String(payload.new.type || '').toLowerCase();
            const isEpisode =
              notifType === 'anime_update' ||
              notifType === 'manga_update' ||
              notifType === 'episode_alert';
            const isSocial = notifType === 'reply' || notifType === 'mention';
            if (isEpisode && settings?.newEpAlerts === false) return;
            if (isSocial && settings?.communityAlerts === false) return;

            emitToast({
              type: 'info',
              title: isEpisode ? 'New Episode' : 'Notification',
              message: payload.new.content || 'New alert received',
              link: payload.new.link,
            });

            sendBrowserPush({
              title: isEpisode ? 'Kagemi · New Episode' : 'Kagemi Alert',
              body: payload.new.content || 'New alert received',
              link: payload.new.link,
              enabled: settings?.pushNotifs !== false,
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, fetchNotifications, settings?.pushNotifs, settings?.newEpAlerts, settings?.communityAlerts]);

  // Guest Traveller Episode Checker (persists into guest inbox across reloads!)
  useEffect(() => {
    if (user || typeof window === 'undefined' || settings?.newEpAlerts === false) return;

    const checkGuestEpisodes = async () => {
      try {
        const localWatchlist = JSON.parse(localStorage.getItem('shadow_watchlist') || '[]');
        const watching = localWatchlist.filter((item: any) => item.status === 'watching' || !item.status);
        if (watching.length === 0) return;

        const res = await fetch('/api/anime/airing-today?page=1&perPage=24&releasedOnly=true');
        if (!res.ok) return;
        const json = await res.json();
        const recentEpisodes: any[] = json.data || json.items || [];
        if (!recentEpisodes || recentEpisodes.length === 0) return;

        const notifiedMap = JSON.parse(localStorage.getItem('shadow_guest_notified') || '{}');
        const newAlerts: NotificationItem[] = [];

        for (const localItem of watching) {
          const localId = String(localItem.id || localItem.anime_id || '').trim();
          const matchNum = localId.match(/(\d+)$/);
          const numId = matchNum ? matchNum[1] : null;

          const matchedAired = recentEpisodes.find((item: any) => {
            const rawId = String(item.id || '').trim();
            return rawId === localId || (numId && rawId === numId);
          });

          if (!matchedAired) continue;

          const latestEp = Number(matchedAired.episode) || 1;
          const watchedEp = Number(localItem.last_episode_number || localItem.episode || localItem.progress) || 0;
          if (watchedEp >= latestEp) continue;

          const notifyKey = `${localId}-ep-${latestEp}`;
          if (notifiedMap[notifyKey]) continue;

          notifiedMap[notifyKey] = true;
          const link = `/play/${localId}?ep=${latestEp}`;
          const content = `Episode ${latestEp} of ${matchedAired.title || localItem.title || localItem.anime_title} is out`;

          newAlerts.push({
            id: `guest-${notifyKey}`,
            user_id: 'guest',
            type: 'anime_update',
            content,
            image_url: matchedAired.poster || localItem.poster || localItem.anime_image,
            link,
            is_read: false,
            created_at: new Date().toISOString(),
          });

          emitToast({
            type: 'info',
            title: 'New Episode',
            message: content,
            link,
          });
        }

        if (newAlerts.length > 0) {
          localStorage.setItem('shadow_guest_notified', JSON.stringify(notifiedMap));
          const updated = addGuestNotifications(newAlerts);
          setNotifications(updated);
        }
      } catch (err) {
        console.warn('Guest episode check error:', err);
      }
    };

    const timer = setTimeout(checkGuestEpisodes, 3000);
    return () => clearTimeout(timer);
  }, [user, settings?.newEpAlerts]);

  const unreadCount = allNotifications.filter(n => !n.is_read).length;

  // 3. Mark all notifications as read (works online & offline for both guests & signed-in)
  const markAllRead = async () => {
    if (allNotifications.length === 0) return;
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setTempNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    markAllNotificationsReadOffline(user?.id, unreadIds);
  };

  // 4. Clear all notifications safely (works online & offline)
  const clearAll = async () => {
    if (allNotifications.length === 0) return;
    const realIds = notifications.map((n) => n.id).filter(Boolean);
    setNotifications([]);
    setTempNotifications([]);
    if (!user) {
      writeGuestNotifications([]);
      return;
    }
    for (const id of realIds) {
      deleteNotificationOffline(user.id, id);
    }
  };

  // 5. Delete single notification (works online & offline)
  const removeNotif = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    setTempNotifications((prev) => prev.filter((n) => n.id !== id));
    deleteNotificationOffline(user?.id, id);
  };

  // 6. Handle click notification (Mark read offline-safe & Navigate)
  const handleNotifClick = async (item: NotificationItem) => {
    if (!item.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setTempNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      markNotificationReadOffline(user?.id, item.id);
    }

    if (item.link?.startsWith('#claim:')) {
      return;
    }
    if (item.link && item.link !== '#claimed') {
      setIsOpen(false);
      // Automatically map any legacy watch notification links into unified /play/
      const target = item.link
        .replace(/^\/donghua-watch\//, '/play/')
        .replace(/^\/watch\//, '/play/');
      router.push(target);
    }
  };

  const [filterTab, setFilterTab] = useState<NotificationCategory>('all');
  const [mounted, setMounted] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [panelMetrics, setPanelMetrics] = useState({ width: 376, height: 320, shiftRight: 0 });

  useEffect(() => {
    setMounted(true);
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  const measurePanel = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const targetW = Math.min(376, vw - 24);
    let shiftRight = 0;
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (rect) {
      const leftRoom = rect.right - 12;
      if (targetW > leftRoom) {
        shiftRight = targetW - leftRoom;
      }
    }
    const rawH = contentRef.current?.scrollHeight || 260;
    const maxH = Math.min(500, window.innerHeight - 168);
    setPanelMetrics({
      width: targetW,
      height: Math.max(200, Math.min(rawH, maxH)),
      shiftRight,
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    measurePanel();
    const raf = requestAnimationFrame(measurePanel);
    window.addEventListener('resize', measurePanel);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measurePanel);
    };
  }, [isOpen, filterTab, allNotifications.length, measurePanel]);

  const getNotifIcon = (type?: string) => {
    switch (type) {
      case 'anime_update':
      case 'EPISODE_ALERT':
        return <KagemiIcon name="tv" size={18} className="text-teal-300" />;
      case 'GUILD_WARNING':
        return <KagemiIcon name="alert" size={18} className="text-amber-300" />;
      case 'REPLY':
        return <KagemiIcon name="message" size={18} className="text-zinc-100" />;
      case 'MENTION':
        return <KagemiIcon name="bell" size={18} className="text-zinc-100" />;
      case 'system':
      case 'GUILD_GIFT':
      case 'STAFF_PROMOTION':
        return <KagemiIcon name="gift" size={18} className="text-teal-200" />;
      default:
        return <KagemiIcon name="bell" size={18} className="text-zinc-300" />;
    }
  };

  const displayFont = { fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif' };
  const bodyFont = { fontFamily: 'var(--font-m3-body), var(--font-poppins), ui-rounded, sans-serif' };
  const isLight = settings?.themeMode === 'light';
  const visibleNotifications =
    filterTab === 'unread'
      ? allNotifications.filter((n) => !n.is_read)
      : filterTab === 'all'
        ? allNotifications
        : allNotifications.filter((n) => classifyNotification(n) === filterTab);

  const morphTransition = {
    type: 'spring' as const,
    stiffness: 420,
    damping: 32,
    mass: 0.78,
  };

  const backdropNode =
    mounted && typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                key="notif-global-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                className="fixed inset-0 cursor-default"
                style={{
                  zIndex: 99990,
                  backgroundColor: isLight ? 'rgba(244,244,245,0.34)' : 'rgba(6,6,9,0.42)',
                  backdropFilter: 'blur(18px) saturate(1.25)',
                  WebkitBackdropFilter: 'blur(18px) saturate(1.25)',
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                }}
              />
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={wrapperRef} className={cn("relative", unboxed ? "w-10 h-10 shrink-0" : "w-full h-full")}>
      {/* Portaled page blur sits BELOW both Top Nav (100000) and Bottom Nav (99999) */}
      {backdropNode}

      {/* Pinned Trigger Button: Bell morphs into X in the exact original Top Nav spot */}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        aria-label={isOpen ? 'Close notifications' : 'Notifications'}
        title={isOpen ? 'Close' : 'Notifications'}
        className={cn(
          "absolute top-0 right-0 w-10 h-10 rounded-full flex items-center justify-center z-30 group ios-tap outline-none transition-colors",
          isOpen
            ? isLight
              ? 'bg-black/[0.08] text-[#09090b]'
              : 'bg-white/[0.14] text-white'
            : unboxed
              ? isLight
                ? 'hover:bg-black/[0.07] text-zinc-700 hover:text-[#09090b]'
                : 'hover:bg-white/[0.1] text-zinc-300 hover:text-white'
              : buttonClassName || 'bg-white/[0.08] hover:bg-white/[0.14]'
        )}
      >
        <span className="relative flex items-center justify-center w-6 h-6">
          <motion.span
            initial={false}
            animate={isOpen ? { opacity: 0, rotate: 90, scale: 0.4 } : { opacity: 1, rotate: 0, scale: 1 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <KagemiIcon name="bell" size={bellSize + 2} strokeWidth={2.2} />
          </motion.span>
          <motion.span
            initial={false}
            animate={isOpen ? { opacity: 1, rotate: 0, scale: 1 } : { opacity: 0, rotate: -90, scale: 0.4 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <KagemiIcon name="close" size={19} strokeWidth={2.9} />
          </motion.span>
        </span>

        {/* Unread numeric pill smoothly hides while expanded */}
        <AnimatePresence>
          {!isOpen && unreadCount > 0 && (
            <motion.span
              key="unread-badge"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ duration: 0.16 }}
              style={displayFont}
              className={cn(
                "absolute min-w-[16px] h-[16px] px-1 text-[10px] font-semibold rounded-full flex items-center justify-center z-20 pointer-events-none leading-none",
                isLight ? "bg-[#09090b] text-white" : "bg-white text-[#09090b]",
                "top-0.5 right-0.5"
              )}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </motion.span>
          )}
        </AnimatePresence>
      </button>

      {/* Morphing Notifications Panel: expands straight FROM bell down BELOW Top Nav (clears header completely!) */}
      <motion.div
        ref={panelRef}
        initial={false}
        animate={
          isOpen
            ? {
                top: 58,
                right: -panelMetrics.shiftRight,
                width: panelMetrics.width,
                height: panelMetrics.height,
                borderRadius: 28,
                opacity: 1,
                scale: 1,
                pointerEvents: 'auto' as const,
                backgroundColor: isLight ? 'rgba(255, 255, 255, 0.80)' : 'rgba(20, 20, 25, 0.76)',
                boxShadow: isLight
                  ? 'inset 0 1px 0 rgba(255,255,255,0.92), 0 28px 70px rgba(0,0,0,0.2)'
                  : 'inset 0 1px 0 rgba(255,255,255,0.14), 0 28px 80px rgba(0,0,0,0.72)',
              }
            : {
                top: 0,
                right: 0,
                width: 40,
                height: 40,
                borderRadius: 20,
                opacity: 0,
                scale: 0.72,
                pointerEvents: 'none' as const,
                backgroundColor: isLight ? 'rgba(255,255,255,0.5)' : 'rgba(20,20,25,0.5)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0), 0 0 0 rgba(0,0,0,0)',
              }
        }
        transition={morphTransition}
        className="absolute overflow-hidden text-left"
        style={{
          zIndex: isOpen ? 100002 : 10,
          transformOrigin: 'top right',
          backdropFilter: 'blur(32px) saturate(1.6)',
          WebkitBackdropFilter: 'blur(32px) saturate(1.6)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Expanded Panel Content */}
        <motion.div
          ref={contentRef}
          initial={false}
          animate={
            isOpen
              ? { opacity: 1, y: 0 }
              : { opacity: 0, y: -8 }
          }
          transition={{ duration: isOpen ? 0.22 : 0.1, delay: isOpen ? 0.08 : 0, ease: [0.32, 0.72, 0, 1] }}
          className="w-full flex flex-col"
          style={{ width: panelMetrics.width }}
        >
          {/* Header */}
          <div className="px-4 pt-4 pb-2.5 flex items-center justify-between gap-2 min-h-[44px]">
            <div className="flex items-baseline gap-2 min-w-0">
              <h3
                style={displayFont}
                className={cn(
                  "text-[18.5px] font-semibold tracking-tight leading-none truncate",
                  isLight ? "text-[#09090b]" : "text-white"
                )}
              >
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span
                  style={bodyFont}
                  className={cn(
                    "text-[12px] font-semibold leading-none shrink-0",
                    isLight ? "text-zinc-500" : "text-zinc-400"
                  )}
                >
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center ios-tap",
                    isLight ? "text-zinc-600 hover:bg-black/[0.06]" : "text-zinc-300 hover:bg-white/[0.1]"
                  )}
                  title="Mark all as read"
                  aria-label="Mark all as read"
                >
                  <KagemiIcon name="check-all" size={18} />
                </button>
              )}
              {allNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearAll}
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center ios-tap",
                    isLight ? "text-zinc-500 hover:text-rose-600 hover:bg-rose-500/10" : "text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10"
                  )}
                  title="Clear all"
                  aria-label="Clear all notifications"
                >
                  <KagemiIcon name="trash" size={17} />
                </button>
              )}
            </div>
          </div>

          {/* Compact Borderless Filter Pills */}
          <div className="px-4 pb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(['all', 'unread', 'episodes', 'social'] as const).map(tab => {
              const active = filterTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  style={displayFont}
                  className={cn(
                    "h-8 px-3.5 rounded-full text-[13px] font-medium ios-tap capitalize",
                    active
                      ? isLight ? "bg-[#09090b] text-white" : "bg-white text-[#09090b]"
                      : isLight
                        ? "bg-black/[0.06] text-zinc-600 hover:bg-black/[0.1]"
                        : "bg-white/[0.08] text-zinc-300 hover:bg-white/[0.14]"
                  )}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* Clean Notification List (zero borders, zero glowing status dots) */}
          <div className="max-h-[380px] overflow-y-auto no-scrollbar px-2.5 pb-3 space-y-1">
            {visibleNotifications.length === 0 ? (
              <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2">
                <div
                  className={cn(
                    "w-12 h-12 rounded-full flex items-center justify-center mb-1",
                    isLight ? "bg-black/[0.05] text-zinc-400" : "bg-white/[0.07] text-zinc-400"
                  )}
                >
                  <KagemiIcon name="bell" size={23} />
                </div>
                <p
                  style={displayFont}
                  className={cn("text-[15.5px] font-semibold", isLight ? "text-zinc-800" : "text-zinc-100")}
                >
                  {filterTab === 'unread' ? 'All caught up' : 'No notifications'}
                </p>
                <span
                  style={bodyFont}
                  className={cn("text-[12.5px] font-medium max-w-[220px]", isLight ? "text-zinc-500" : "text-zinc-400")}
                >
                  {filterTab === 'unread'
                    ? 'You have read everything.'
                    : 'Updates and replies will appear here.'}
                </span>
              </div>
            ) : (
              visibleNotifications.map(item => {
                const timeAgo = item.created_at
                  ? formatDistanceToNow(new Date(item.created_at), { addSuffix: true })
                  : '';

                return (
                  <div
                    key={item.id}
                    onClick={() => handleNotifClick(item)}
                    className={cn(
                      "relative p-2.5 rounded-[20px] flex items-start gap-3 transition-colors cursor-pointer group",
                      !item.is_read
                        ? isLight ? "bg-black/[0.05] hover:bg-black/[0.08]" : "bg-white/[0.08] hover:bg-white/[0.12]"
                        : isLight ? "hover:bg-black/[0.04]" : "hover:bg-white/[0.06]"
                    )}
                  >
                    {/* Thumbnail / Soft Icon Tile */}
                    <div className="shrink-0 mt-0.5">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt=""
                          className="w-11 h-11 rounded-[14px] object-cover"
                        />
                      ) : (
                        <div
                          className={cn(
                            "w-11 h-11 rounded-[14px] flex items-center justify-center",
                            isLight ? "bg-black/[0.06]" : "bg-white/[0.09]"
                          )}
                        >
                          {getNotifIcon(item.type)}
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 pr-5">
                      <p
                        style={bodyFont}
                        className={cn(
                          "text-[13.5px] leading-snug",
                          !item.is_read
                            ? isLight ? "text-[#09090b] font-bold" : "text-white font-bold"
                            : isLight ? "text-zinc-600 font-medium" : "text-zinc-300 font-medium"
                        )}
                      >
                        {item.content}
                      </p>
                      {timeAgo && (
                        <span
                          style={bodyFont}
                          className={cn(
                            "text-[11.5px] font-medium mt-1 block",
                            isLight ? "text-zinc-500" : "text-zinc-400"
                          )}
                        >
                          {timeAgo}
                        </span>
                      )}

                      {item.link?.startsWith('#claim:') && (
                        <button
                          type="button"
                          onClick={(e) => handleClaimGift(item, e)}
                          disabled={claimingId === item.id}
                          style={displayFont}
                          className={cn(
                            "mt-2 h-8 px-4 rounded-full font-medium text-[12.5px] inline-flex items-center gap-1.5 ios-tap cursor-pointer",
                            isLight ? "bg-[#09090b] text-white" : "bg-white text-[#09090b]"
                          )}
                        >
                          {claimingId === item.id ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <KagemiIcon name="gift" size={14} />
                          )}
                          <span>Claim gift</span>
                        </button>
                      )}

                      {item.link === '#claimed' && (
                        <div
                          style={bodyFont}
                          className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] text-teal-300 font-semibold"
                        >
                          <KagemiIcon name="check" size={13} />
                          <span>Claimed</span>
                        </div>
                      )}
                    </div>

                    {/* Dismiss single */}
                    <button
                      type="button"
                      onClick={e => removeNotif(item.id, e)}
                      className={cn(
                        "absolute top-2.5 right-2.5 w-6 h-6 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity",
                        isLight ? "text-zinc-500 hover:bg-black/[0.08]" : "text-zinc-400 hover:text-white hover:bg-white/[0.12]"
                      )}
                      title="Remove"
                      aria-label="Remove notification"
                    >
                      <KagemiIcon name="close" size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}