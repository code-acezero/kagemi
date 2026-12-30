/**
 * Kagemi Unified Progression Engine
 * Single source of truth connecting:
 *   - Levels & XP curve (matches SQL `compute_level_from_xp`)
 *   - 7-Day Daily Check-In Streak (server-authoritative via `claim_daily_checkin` RPC)
 *   - Daily Tasks (anti-double-claim via `claim_task_reward_atomic` RPC)
 *   - Immutable Coin Ledger (`coin_transactions`)
 *   - Global real-time event sync (`kagemi-progression-updated`)
 */

import { supabase } from '@/lib/supabase';
import { KagemiIconName } from '@/components/UIx/KagemiIcons';
import { getDailyTasksState, incrementTaskProgress, STREAK_REWARDS } from '@/lib/dailyTasks';

export const STREAK_COIN_REWARDS = STREAK_REWARDS; // [5, 10, 15, 20, 25, 35, 75]
export const STREAK_XP_REWARDS = [25, 35, 45, 60, 75, 100, 160];

export interface UnifiedTaskItem {
  id: string;
  title: string;
  desc: string;
  category: 'daily' | 'routine';
  rewardCoins: number;
  rewardXp: number;
  target: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
  icon: KagemiIconName;
}

export interface CoinLedgerEntry {
  id: string;
  amount: number;
  reason: string;
  ref_id?: string | null;
  balance_after: number;
  created_at: string;
}

export function getUtcTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

const ICON_MAP: Record<string, KagemiIconName> = {
  CalendarCheck: 'calendar',
  Tv: 'tv',
  Compass: 'explore',
  Heart: 'heart',
  MessageSquare: 'message',
  PenTool: 'compose',
  Bookmark: 'bookmark',
  Crown: 'star',
  Layers: 'layers',
};

const XP_MAP: Record<string, number> = {
  daily_checkin: 25,
  watch_anime: 45,
  explore_catalog: 20,
  boop_pet: 15,
  social_comment: 30,
  create_post: 40,
  save_anime: 20,
};

export function emitProgressionUpdate(detail?: { coins?: number; xp?: number; level?: number; streak?: number }) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('kagemi-progression-updated', { detail }));
  window.dispatchEvent(new CustomEvent('shadow-coins-updated', { detail }));
  window.dispatchEvent(new CustomEvent('shadow-daily-tasks-updated', { detail }));
}

/**
 * Load unified task list merged with server-authoritative claims from `user_task_claims`.
 */
export async function loadUnifiedTasks(userId?: string): Promise<{
  tasks: UnifiedTaskItem[];
  streak: number;
  checkedInToday: boolean;
  coins: number;
  xp: number;
  level: number;
  ledger: CoinLedgerEntry[];
}> {
  const todayKey = getUtcTodayKey();
  const localTasks = getDailyTasksState(userId || 'guest');

  let claimedIds = new Set<string>();
  let streak = 0;
  let checkedInToday = false;
  let coins = 0;
  let xp = 0;
  let level = 1;
  let ledger: CoinLedgerEntry[] = [];

  if (userId && userId !== 'guest' && supabase) {
    const [profileRes, claimsRes, ledgerRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('daily_streak, last_checkin_date, coins, xp, level')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('user_task_claims')
        .select('task_id')
        .eq('user_id', userId)
        .eq('period_key', todayKey),
      supabase
        .from('coin_transactions')
        .select('id, amount, reason, ref_id, balance_after, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(8),
    ]);

    if (profileRes.data) {
      streak = Number(profileRes.data.daily_streak) || 0;
      checkedInToday = profileRes.data.last_checkin_date === todayKey;
      coins = Number(profileRes.data.coins) || 0;
      xp = Number(profileRes.data.xp) || 0;
      level = Number(profileRes.data.level) || 1;
    }
    if (claimsRes.data) {
      claimedIds = new Set(claimsRes.data.map((r: any) => String(r.task_id)));
    }
    if (ledgerRes.data) {
      ledger = ledgerRes.data as CoinLedgerEntry[];
    }
  }

  const tasks: UnifiedTaskItem[] = localTasks
    .filter((t) => t.id !== 'daily_checkin')
    .map((t) => {
      const serverClaimed = claimedIds.has(t.id);
      return {
        id: t.id,
        title: t.title,
        desc: t.desc,
        category: t.category,
        rewardCoins: t.reward,
        rewardXp: XP_MAP[t.id] ?? 25,
        target: t.target,
        progress: Math.min(t.target, t.progress),
        completed: t.completed || serverClaimed,
        claimed: t.claimed || serverClaimed,
        icon: ICON_MAP[t.iconName] || 'bolt',
      };
    });

  return { tasks, streak, checkedInToday, coins, xp, level, ledger };
}

export async function performServerCheckIn(): Promise<{
  ok: boolean;
  alreadyClaimed?: boolean;
  streak?: number;
  rewardCoins?: number;
  rewardXp?: number;
  coins?: number;
  xp?: number;
  level?: number;
  leveledUp?: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: 'Database unavailable' };
  const { data, error } = await supabase.rpc('claim_daily_checkin');
  if (error) return { ok: false, error: error.message };
  if (data?.ok) {
    emitProgressionUpdate({
      coins: data.coins,
      xp: data.xp,
      level: data.level,
      streak: data.streak,
    });
  }
  return {
    ok: Boolean(data?.ok),
    alreadyClaimed: Boolean(data?.already_claimed),
    streak: data?.streak,
    rewardCoins: data?.reward_coins,
    rewardXp: data?.reward_xp,
    coins: data?.coins,
    xp: data?.xp,
    level: data?.level,
    leveledUp: Boolean(data?.leveled_up),
  };
}

export async function performServerTaskClaim(task: UnifiedTaskItem): Promise<{
  ok: boolean;
  alreadyClaimed?: boolean;
  coins?: number;
  xp?: number;
  level?: number;
  leveledUp?: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: 'Database unavailable' };
  const todayKey = getUtcTodayKey();
  const { data, error } = await supabase.rpc('claim_task_reward_atomic', {
    p_task_id: task.id,
    p_period_key: todayKey,
    p_coins: task.rewardCoins,
    p_xp: task.rewardXp,
  });
  if (error) return { ok: false, error: error.message };
  if (data?.ok) {
    emitProgressionUpdate({
      coins: data.coins,
      xp: data.xp,
      level: data.level,
    });
  }
  return {
    ok: Boolean(data?.ok),
    alreadyClaimed: Boolean(data?.already_claimed),
    coins: data?.coins,
    xp: data?.xp,
    level: data?.level,
    leveledUp: Boolean(data?.leveled_up),
  };
}

export function trackGlobalTaskProgress(userId: string | undefined, taskId: string, amount = 1) {
  if (!userId || userId === 'guest') return;
  try {
    incrementTaskProgress(userId, taskId, amount);
    emitProgressionUpdate();
  } catch {}
}

export function formatLedgerReason(reason: string): string {
  switch (reason) {
    case 'daily_checkin':
      return 'Daily check-in';
    case 'task_reward':
      return 'Task reward';
    case 'frame_purchase':
      return 'Avatar frame';
    case 'level_reward':
      return 'Level milestone';
    default:
      return reason.replace(/_/g, ' ');
  }
}
