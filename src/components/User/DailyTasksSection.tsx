'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import KagemiCoin from '@/components/UIx/KagemiCoin';
import {
  STREAK_COIN_REWARDS,
  STREAK_XP_REWARDS,
  UnifiedTaskItem,
  CoinLedgerEntry,
  loadUnifiedTasks,
  performServerCheckIn,
  performServerTaskClaim,
  formatLedgerReason,
} from '@/lib/progressionEngine';
import { playGummyPop, playSquishyJelly } from '@/lib/audioManager';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

interface DailyTasksSectionProps {
  userId?: string;
  onCoinsUpdated?: () => void;
}

export default function DailyTasksSection({ userId = 'guest', onCoinsUpdated }: DailyTasksSectionProps) {
  const [tasks, setTasks] = useState<UnifiedTaskItem[]>([]);
  const [streak, setStreak] = useState(0);
  const [checkedInToday, setCheckedInToday] = useState(false);
  const [coins, setCoins] = useState(0);
  const [ledger, setLedger] = useState<CoinLedgerEntry[]>([]);
  const [busyCheckIn, setBusyCheckIn] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAll = useCallback(async () => {
    try {
      const snap = await loadUnifiedTasks(userId);
      setTasks(snap.tasks);
      setStreak(snap.streak);
      setCheckedInToday(snap.checkedInToday);
      setCoins(snap.coins);
      setLedger(snap.ledger);
    } catch (err) {
      console.error('Load tasks error:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    refreshAll();
    const handleSync = () => refreshAll();
    window.addEventListener('kagemi-progression-updated', handleSync);
    window.addEventListener('shadow-daily-tasks-updated', handleSync);
    return () => {
      window.removeEventListener('kagemi-progression-updated', handleSync);
      window.removeEventListener('shadow-daily-tasks-updated', handleSync);
    };
  }, [refreshAll]);

  const handleCheckIn = async () => {
    if (busyCheckIn || checkedInToday) return;
    if (!userId || userId === 'guest') {
      window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
      return;
    }
    setBusyCheckIn(true);
    playGummyPop(0.35);
    const res = await performServerCheckIn();
    setBusyCheckIn(false);

    if (res.ok) {
      const lvNote = res.leveledUp ? ` · Leveled up to Lv. ${res.level}!` : '';
      toast.success(`Day ${res.streak} claimed: +${res.rewardCoins} coins, +${res.rewardXp} XP${lvNote}`);
      await refreshAll();
      onCoinsUpdated?.();
    } else if (res.alreadyClaimed) {
      setCheckedInToday(true);
      toast.info("Today's check-in is already claimed.");
    } else {
      toast.error(res.error || 'Could not claim check-in');
    }
  };

  const handleClaimTask = async (task: UnifiedTaskItem) => {
    if (busyTaskId || task.claimed || !task.completed) return;
    setBusyTaskId(task.id);
    playSquishyJelly();
    const res = await performServerTaskClaim(task);
    setBusyTaskId(null);

    if (res.ok) {
      const lvNote = res.leveledUp ? ` · Lv. ${res.level}!` : '';
      toast.success(`+${task.rewardCoins} coins, +${task.rewardXp} XP${lvNote}`);
      await refreshAll();
      onCoinsUpdated?.();
    } else if (res.alreadyClaimed) {
      toast.info('Reward already claimed today.');
      await refreshAll();
    } else {
      toast.error(res.error || 'Could not claim reward');
    }
  };

  const completedCount = tasks.filter((t) => t.completed || t.claimed).length;

  return (
    <div className="w-full space-y-6 font-sans">
      {/* ── 1. 7-Day Daily Check-In Streak ── */}
      <section className="rounded-[30px] bg-white/[0.032] p-5 sm:p-7">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <KagemiIcon name="calendar" size={44} active className="shrink-0 text-white" />
            <div className="flex flex-col justify-center">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2 className="text-[20px] font-semibold leading-[1.1] tracking-tight text-white">
                  Daily Check-In
                </h2>
                <span
                  className="text-[12.5px] font-semibold text-[#f87171]"
                >
                  {streak} day streak
                </span>
              </div>
              <p className="mt-1 inline-flex items-center gap-1.5 text-[12.5px] leading-none text-white/48">
                <span>Daily rewards · Day 7</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#f3e6cc]">
                  +75
                  <KagemiCoin size={16} />
                </span>
              </p>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            disabled={checkedInToday || busyCheckIn}
            onClick={handleCheckIn}
            className={cn(
              'flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-[13px] font-semibold transition-colors cursor-pointer disabled:cursor-default',
              checkedInToday
                ? 'bg-white/[0.07] text-[#f87171]'
                : 'bg-white text-[#09090b] hover:bg-white/90'
            )}
          >
            <KagemiIcon name={checkedInToday ? 'check' : 'gift'} size={16} active={!checkedInToday} />
            <span>
              {busyCheckIn
                ? 'Claiming...'
                : checkedInToday
                  ? 'Checked in today'
                  : 'Claim daily bonus'}
            </span>
          </motion.button>
        </div>

        {/* 7-Day Escalating Strip */}
        <div className="grid grid-cols-7 gap-2 sm:gap-3">
          {STREAK_COIN_REWARDS.map((reward, idx) => {
            const day = idx + 1;
            const isClaimed = day <= streak && (checkedInToday || streak > 0);
            const isNext = !checkedInToday && day === (streak >= 7 ? 1 : streak + 1);
            const isJackpot = day === 7;
            return (
              <div
                key={day}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 rounded-[20px] px-1.5 py-3 text-center transition-colors sm:py-3.5',
                  isClaimed
                    ? 'bg-[#b91c1c]/[0.22] text-[#f87171]'
                    : isNext
                      ? 'bg-[#f3e6cc]/[0.14] text-[#f3e6cc]'
                      : isJackpot
                        ? 'bg-white/[0.06] text-white/85'
                        : 'bg-white/[0.03] text-white/45'
                )}
              >
                <span className="text-[10.5px] font-medium opacity-75">D{day}</span>
                {isClaimed ? (
                  <KagemiIcon name="check" size={16} strokeWidth={2.6} />
                ) : isJackpot ? (
                  <div className="inline-flex items-center gap-1">
                    <KagemiCoin size={18} />
                    <span className="text-[13px] font-semibold tabular-nums text-[#f3e6cc]">+{reward}</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1">
                    <KagemiCoin size={15} />
                    <span className="text-[13.5px] font-semibold tabular-nums">+{reward}</span>
                  </div>
                )}
                <span className="hidden text-[10px] opacity-60 sm:block">
                  +{STREAK_XP_REWARDS[idx]} XP
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── 2. Daily & Routine Tasks ── */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 px-1 pt-2">
          <div className="flex items-center gap-3.5">
            <KagemiIcon name="bolt" size={40} active className="shrink-0 text-white" />
            <div className="flex flex-col justify-center">
              <h3 className="text-[24px] sm:text-[26px] font-semibold leading-[1.12] tracking-tight text-white">
                Daily Tasks
              </h3>
              <p className="mt-1 text-[13px] leading-none text-white/46">
                Complete quests to earn coins &amp; XP.
              </p>
            </div>
          </div>
          <span className="shrink-0 pb-1 text-[13.5px] font-medium text-white/48 tabular-nums whitespace-nowrap">
            {completedCount} / {tasks.length} done
          </span>
        </div>

        {loading ? (
          <div className="space-y-2 rounded-[30px] bg-white/[0.03] p-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-[68px] rounded-[18px] bg-white/[0.03]" />
            ))}
          </div>
        ) : (
          <div className="overflow-hidden rounded-[30px] bg-white/[0.03] divide-y divide-white/[0.05]">
            {tasks.map((task) => {
              const pct = Math.min(100, Math.round((task.progress / Math.max(1, task.target)) * 100));
              const canClaim = task.completed && !task.claimed;
              return (
                <div
                  key={task.id}
                  className={cn(
                    'flex flex-col gap-3.5 px-5 py-4 transition-colors sm:px-6 sm:py-5',
                    task.claimed
                      ? 'opacity-55'
                      : canClaim
                        ? 'bg-white/[0.04]'
                        : 'hover:bg-white/[0.025]'
                  )}
                >
                  {/* Top Row: Big Cutout Icon + Title/Subtext on Left, Rewards + Action on Right */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-4">
                      <KagemiIcon
                        name={task.icon}
                        size={46}
                        active
                        className={cn(
                          'shrink-0',
                          task.claimed
                            ? 'text-[#f87171]'
                            : canClaim
                              ? 'text-[#f3e6cc]'
                              : 'text-white'
                        )}
                      />

                      <div className="flex min-w-0 flex-col justify-center gap-0.5">
                        <p className="truncate text-[16.5px] font-semibold leading-[1.15] text-white">
                          {task.title}
                        </p>
                        <p className="line-clamp-1 text-[13px] leading-tight text-white/48">
                          {task.desc}
                        </p>
                      </div>
                    </div>

                    {/* Right Side: Rewards Stack + Claim/Done Action */}
                    <div className="flex shrink-0 items-center gap-4">
                      <div className="flex flex-col items-end justify-center gap-0.5 leading-none">
                        <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#f3e6cc] tabular-nums">
                          <KagemiCoin size={20} />
                          +{task.rewardCoins}
                        </span>
                        <span className="text-[11.5px] font-semibold text-[#f87171] tabular-nums">
                          +{task.rewardXp} XP
                        </span>
                      </div>

                      {task.claimed ? (
                        <span className="flex h-9 shrink-0 items-center gap-1.5 text-[12.5px] font-semibold text-[#f87171]">
                          <KagemiIcon name="check" size={16} strokeWidth={2.6} />
                          <span className="hidden sm:inline">Done</span>
                        </span>
                      ) : canClaim ? (
                        <button
                          type="button"
                          disabled={busyTaskId === task.id}
                          onClick={() => handleClaimTask(task)}
                          className="h-9 shrink-0 rounded-full bg-white px-5 text-[12.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
                        >
                          {busyTaskId === task.id ? '...' : 'Claim'}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Full-width Plump Progress Bar + Unified Count/Percentage Readout */}
                  <div className="flex w-full items-center gap-3.5 pl-[62px]">
                    <div className="h-[7px] flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all duration-300',
                          task.claimed || task.completed
                            ? 'bg-[#b91c1c]'
                            : pct > 0
                              ? 'bg-white'
                              : 'bg-white/25'
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[12px] font-medium tabular-nums">
                      <span className="text-white/48">
                        {task.progress}/{task.target}
                      </span>
                      <span className="text-white/25">·</span>
                      <span
                        className={cn(
                          'min-w-[30px] text-right font-semibold',
                          task.claimed || task.completed ? 'text-[#f87171]' : 'text-white/75'
                        )}
                      >
                        {pct}%
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 3. Recent Coin Ledger (Audit Trail) ── */}
      {ledger.length > 0 && (
        <section className="rounded-[28px] bg-white/[0.025] p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[15px] font-semibold text-white">Coin History</h3>
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#f3e6cc]">
              <KagemiCoin size={18} />
              <span>{coins}</span>
            </span>
          </div>
          <div className="space-y-1.5">
            {ledger.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-3 rounded-[16px] bg-white/[0.03] px-3.5 py-2.5 text-[13px]"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-white/85">
                    {formatLedgerReason(tx.reason)}
                  </p>
                  <p className="text-[11px] text-white/35">
                    {formatDistanceToNow(new Date(tx.created_at), { addSuffix: true })}
                  </p>
                </div>
                <span
                  className={cn(
                    'shrink-0 text-[13px] font-semibold tabular-nums',
                    tx.amount >= 0 ? 'text-[#f87171]' : 'text-white/55'
                  )}
                >
                  {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
