"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { createPortal } from 'react-dom';
import { Lock, Users } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { getDisplayName } from '@/lib/identity';
import { playGummyTap, playGummyPop } from '@/lib/audioManager';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ClanDetails from './ClanDetails';
import ClanEmblemModal, { getRandomClanEmblem } from './ClanEmblemModal';
import { addClanXP } from './ClanLevelBadge';
import ClanAvatar from './ClanAvatar';

export interface Clan {
  id: string;
  name: string;
  description: string;
  avatar_url: string;
  banner_url: string;
  owner_id: string;
  privacy: string;
  created_at: string;
  level?: number;
  xp?: number;
  owner?: { username?: string; full_name?: string; avatar_url?: string };
  member_count?: number;
}

export default function ClanSystem({ onClanOpen }: { onClanOpen?: (isOpen: boolean) => void }) {
  const searchParams = useSearchParams();
  const clanParam = searchParams.get('clan');

  const { user } = useAuth();
  const [clans, setClans] = useState<Clan[]>([]);
  const [userClanIds, setUserClanIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'discover' | 'myclans'>('discover');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClan, setSelectedClan] = useState<Clan | null>(null);

  // Create form states
  const [clanName, setClanName] = useState('');
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [emblemModalOpen, setEmblemModalOpen] = useState(false);
  const [privacy, setPrivacy] = useState<'public' | 'private'>('public');
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    onClanOpen?.(!!selectedClan);
  }, [selectedClan, onClanOpen]);

  const fetchClans = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      let { data, error } = await supabase
        .from('clans')
        .select('*, profiles!clans_owner_id_fkey(username, full_name, avatar_url)')
        .order('created_at', { ascending: false });

      if (error) {
        const retry = await supabase
          .from('clans')
          .select('*, profiles!clans_owner_id_fkey(username, avatar_url)')
          .order('created_at', { ascending: false });
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      // Batch live member counts from clan_members
      const clanIds = (data || []).map((c: any) => c.id);
      const memberCounts = new Map<string, number>();
      if (clanIds.length > 0) {
        const { data: allMembers } = await supabase
          .from('clan_members')
          .select('clan_id')
          .in('clan_id', clanIds);
        (allMembers || []).forEach((m: any) => {
          memberCounts.set(m.clan_id, (memberCounts.get(m.clan_id) || 0) + 1);
        });
      }

      const mappedData: Clan[] = (data || []).map((clan: any) => ({
        ...clan,
        owner: clan.profiles,
        member_count: Math.max(1, memberCounts.get(clan.id) || clan.member_count || 1),
      }));

      // Rank descending -> Activity tiebreaker -> Recency
      mappedData.sort((a, b) => {
        const rankA = Number(a.level) || 1;
        const rankB = Number(b.level) || 1;
        if (rankA !== rankB) return rankB - rankA;
        const activityA = (Number(a.member_count) || 1) * 1000 + (Number(a.xp) || 0);
        const activityB = (Number(b.member_count) || 1) * 1000 + (Number(b.xp) || 0);
        if (activityA !== activityB) return activityB - activityA;
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });

      setClans(mappedData);

      if (user) {
        const { data: memData } = await supabase
          .from('clan_members')
          .select('clan_id')
          .eq('user_id', user.id);
        setUserClanIds((memData || []).map((m: any) => m.clan_id));
      }
    } catch (err) {
      console.error('Fetch clans error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClans();
    if (!supabase) return;
    const channel = supabase
      .channel('public:clans_and_members')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clans' }, () => fetchClans())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clan_members' }, () => fetchClans())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  useEffect(() => {
    if (clans.length > 0) {
      if (clanParam && !selectedClan) {
        const clan = clans.find((c) => c.name === clanParam);
        if (clan) setSelectedClan(clan);
      } else if (!clanParam && selectedClan) {
        setSelectedClan(null);
      }
    }
  }, [clanParam, clans, selectedClan]);

  const handleClanSelect = (clan: Clan | null) => {
    playGummyTap();
    setSelectedClan(clan);
    if (clan) {
      window.history.pushState(null, '', `?tab=clans&clan=${encodeURIComponent(clan.name)}`);
    } else {
      window.history.pushState(null, '', `?tab=clans`);
    }
  };

  const handleCreateClan = async () => {
    if (!user || !supabase) {
      toast.error('Sign in to create a clan');
      return;
    }
    if (!clanName.trim()) {
      toast.error('Clan name is required');
      return;
    }

    setIsCreating(true);
    playGummyPop(0.35);
    try {
      const finalAvatar = avatarUrl.trim() || getRandomClanEmblem();
      const { data: clan, error } = await supabase
        .from('clans')
        .insert({
          name: clanName.trim(),
          description: description.trim(),
          avatar_url: finalAvatar,
          owner_id: user.id,
          privacy,
        })
        .select()
        .single();

      if (error) throw error;

      await supabase.from('clan_members').insert({
        clan_id: clan.id,
        user_id: user.id,
        role: 'owner',
      });

      const { data: conv } = await supabase
        .from('chat_conversations')
        .insert({ type: 'clan', clan_id: clan.id })
        .select()
        .single();

      if (conv) {
        await supabase.from('chat_participants').insert({
          conversation_id: conv.id,
          user_id: user.id,
        });
      }

      toast.success(`Clan "${clan.name}" created!`);
      setClanName('');
      setDescription('');
      setAvatarUrl('');
      setPrivacy('public');
      setCreateModalOpen(false);
      fetchClans();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create clan');
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinClan = async (clanId: string) => {
    if (!user || !supabase) {
      toast.error('Sign in to join a clan');
      return;
    }
    playGummyPop(0.3);
    try {
      await supabase.from('clan_members').insert({
        clan_id: clanId,
        user_id: user.id,
        role: 'member',
      });

      const { data: conv } = await supabase
        .from('chat_conversations')
        .select('id')
        .eq('clan_id', clanId)
        .maybeSingle();

      if (conv) {
        await supabase.from('chat_participants').upsert(
          { conversation_id: conv.id, user_id: user.id },
          { onConflict: 'conversation_id, user_id' }
        );
      }

      await addClanXP(supabase, clanId, 100);
      toast.success('Joined clan! +100 CP');
      setUserClanIds((prev) => [...prev, clanId]);
      fetchClans();
    } catch {
      toast.error('Could not join clan');
    }
  };

  const visibleClans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clans.filter((c) => {
      const isOwner = Boolean(user && c.owner_id === user.id);
      if (activeTab === 'myclans' && !isOwner && !userClanIds.includes(c.id)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q) ||
        getDisplayName(c.owner, '').toLowerCase().includes(q)
      );
    });
  }, [clans, activeTab, userClanIds, searchQuery, user]);

  const myClansCount = useMemo(() => {
    return clans.filter((c) => (user && c.owner_id === user.id) || userClanIds.includes(c.id)).length;
  }, [clans, userClanIds, user]);

  if (selectedClan) {
    return (
      <ClanDetails
        clan={selectedClan}
        onBack={() => handleClanSelect(null)}
        onUpdate={fetchClans}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Editorial Canvas Header — aligned flush with OtakuVerse & Industry News */}
      <header className="space-y-4 pt-0 pb-2">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-[30px] font-semibold leading-[1.05] tracking-[-0.02em] text-white sm:text-[32px]">
              Clans
            </h2>
            {!loading && (
              <p className="text-[13.5px] font-medium text-white/42">
                {activeTab === 'myclans'
                  ? `${visibleClans.length} joined`
                  : `${clans.length} ${clans.length === 1 ? 'clan' : 'clans'}`}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setCreateModalOpen(true);
            }}
            className="exp-press mb-0.5 flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#f3e6cc] px-5 text-[13.5px] font-semibold text-[#161412] transition-transform hover:scale-[1.02] cursor-pointer"
          >
            <KagemiIcon name="plus" size={16} strokeWidth={2.7} />
            <span>Create</span>
          </button>
        </div>

        {/* Clean Unboxed Controls Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <nav className="flex items-center gap-5 border-b border-white/[0.06] sm:border-b-0">
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setActiveTab('discover');
              }}
              className={cn(
                'relative pb-2 text-[14px] font-semibold transition-colors cursor-pointer sm:pb-1',
                activeTab === 'discover' ? 'text-white' : 'text-white/42 hover:text-white/75'
              )}
            >
              Discover
              {activeTab === 'discover' && (
                <motion.span
                  layoutId="clans-tab-indicator"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[#f3e6cc]"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setActiveTab('myclans');
              }}
              className={cn(
                'relative pb-2 text-[14px] font-semibold transition-colors cursor-pointer sm:pb-1',
                activeTab === 'myclans' ? 'text-white' : 'text-white/42 hover:text-white/75'
              )}
            >
              My Clans
              {myClansCount > 0 && (
                <span className="ml-1.5 text-[12px] text-white/40">{myClansCount}</span>
              )}
              {activeTab === 'myclans' && (
                <motion.span
                  layoutId="clans-tab-indicator"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[#f3e6cc]"
                />
              )}
            </button>
          </nav>

          <div className="relative w-full sm:w-[230px]">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/38">
              <KagemiIcon name="search" size={14} />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search clans"
              className="h-9 w-full rounded-full bg-white/[0.045] pl-9 pr-4 text-[13px] text-white placeholder-white/35 outline-none transition-colors focus:bg-white/[0.08]"
            />
          </div>
        </div>
      </header>

      {/* Clan Cards List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-4 rounded-[26px] bg-white/[0.03] p-5">
              <div className="exp-skeleton h-14 w-14 shrink-0 rounded-[18px]" />
              <div className="flex-1 space-y-2">
                <div className="exp-skeleton h-4 w-40 rounded-full" />
                <div className="exp-skeleton h-3 w-3/4 rounded-full" />
                <div className="exp-skeleton h-3 w-28 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleClans.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-[28px] bg-white/[0.028] px-6 py-14 text-center">
          <KagemiIcon name="shield" size={28} className="text-white/25" />
          <p className="text-[15px] font-semibold text-white/80">
            {activeTab === 'myclans' ? "You haven't joined any clans yet" : 'No clans found'}
          </p>
          <p className="text-[13px] text-white/45">
            {searchQuery
              ? `Nothing matched "${searchQuery}".`
              : 'Be the first to create a clan and invite your squad.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleClans.map((clan) => {
            const isOwner = Boolean(user && clan.owner_id === user.id);
            const isMember = isOwner || userClanIds.includes(clan.id);
            const isPrivate = clan.privacy === 'private';

            return (
              <div
                key={clan.id}
                onClick={() => handleClanSelect(clan)}
                className="group flex items-center justify-between gap-4 rounded-[26px] bg-white/[0.03] px-4 py-4 transition-colors duration-200 hover:bg-white/[0.052] sm:px-5 cursor-pointer"
              >
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  {/* Upgraded Slim Monet Rank Frame + Optional Corner Crest */}
                  <ClanAvatar clan={clan} showBadge className="h-14 w-14 shrink-0" />

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h3 className="truncate text-[16.5px] font-semibold leading-tight text-white transition-colors group-hover:text-[#f3e6cc]">
                        {clan.name}
                      </h3>
                      <span className="text-[12px] font-medium text-[#f3e6cc]/85">
                        Lv. {clan.level || 1}
                      </span>
                      {isOwner && (
                        <span className="text-[11.5px] font-medium text-[#5eead4]/90">
                          Owner
                        </span>
                      )}
                      {isPrivate && (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-white/45">
                          <Lock size={10} /> Private
                        </span>
                      )}
                    </div>

                    {clan.description && (
                      <p className="line-clamp-1 text-[13.5px] leading-snug text-white/55">
                        {clan.description}
                      </p>
                    )}

                    <p className="truncate text-[12px] font-medium text-white/38">
                      {clan.member_count || 1} {(clan.member_count || 1) === 1 ? 'member' : 'members'}
                      {' · '}
                      {isPrivate ? 'Private' : 'Public'}
                      {' · '}
                      {getDisplayName(clan.owner, 'Founder')}
                    </p>
                  </div>
                </div>

                <div className="shrink-0">
                  {isMember ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClanSelect(clan);
                      }}
                      className="flex h-9 items-center justify-center gap-1 rounded-full bg-white/[0.08] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/[0.15] cursor-pointer"
                    >
                      <span>Open</span>
                      <KagemiIcon name="chevron-right" size={13} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleJoinClan(clan.id);
                      }}
                      className="flex h-9 items-center justify-center rounded-full bg-[#f3e6cc] px-5 text-[13px] font-semibold text-[#161412] transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer"
                    >
                      Join
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Clan Modal — Borderless Frosted Nholm Sheet */}
      {typeof window !== 'undefined' &&
        createModalOpen &&
        createPortal(
          <AnimatePresence>
            <div className="fixed inset-0 z-[20000] flex items-end justify-center bg-black/70 p-0 backdrop-blur-xl sm:items-center sm:p-6">
              <div
                className="absolute inset-0"
                onClick={() => setCreateModalOpen(false)}
              />
              <motion.div
                initial={{ y: 24, opacity: 0, scale: 0.98 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 24, opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
                className="relative z-10 w-full max-w-md space-y-5 overflow-y-auto rounded-t-[32px] bg-[#101014]/95 p-6 shadow-[0_32px_90px_rgba(0,0,0,0.82)] backdrop-blur-2xl sm:rounded-[32px]"
                style={{ maxHeight: '88dvh' }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f3e6cc]/14 text-[#f3e6cc]">
                      <KagemiIcon name="shield" size={18} active />
                    </span>
                    <h3 className="text-[19px] font-semibold tracking-tight text-white">
                      Create Clan
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/60 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
                  >
                    <KagemiIcon name="close" size={15} />
                  </button>
                </div>

                <div className="space-y-4">
                  {/* Emblem Row */}
                  <div className="flex items-center gap-4 rounded-[22px] bg-white/[0.045] p-3.5">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-[18px] bg-black/40">
                      <img
                        src={avatarUrl || 'https://cdn.myanimelist.net/images/characters/8/422170.jpg'}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-[13px] font-medium text-white/80">
                        {avatarUrl ? 'Selected emblem' : 'Random emblem if left empty'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setEmblemModalOpen(true)}
                        className="rounded-full bg-white/[0.08] px-3.5 py-1.5 text-[12px] font-medium text-[#f3e6cc] transition-colors hover:bg-white/[0.14] cursor-pointer"
                      >
                        Choose emblem
                      </button>
                    </div>
                  </div>

                  {/* Clan Name */}
                  <div className="space-y-1.5">
                    <label className="block pl-1 text-[13px] font-medium text-white/65">
                      Clan name
                    </label>
                    <input
                      type="text"
                      value={clanName}
                      onChange={(e) => setClanName(e.target.value)}
                      maxLength={40}
                      placeholder="Shadow Garden..."
                      className="h-12 w-full rounded-[20px] bg-white/[0.055] px-4 text-[14.5px] text-white placeholder-white/32 outline-none transition-colors focus:bg-white/[0.09]"
                    />
                  </div>

                  {/* Description */}
                  <div className="space-y-1.5">
                    <label className="block pl-1 text-[13px] font-medium text-white/65">
                      Description
                    </label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={3}
                      maxLength={240}
                      placeholder="What is your clan about?"
                      className="w-full resize-none rounded-[20px] bg-white/[0.055] p-4 text-[14px] text-white placeholder-white/32 outline-none transition-colors focus:bg-white/[0.09]"
                    />
                  </div>

                  {/* Privacy Toggle */}
                  <div className="flex items-center justify-between rounded-[20px] bg-white/[0.045] p-2">
                    <button
                      type="button"
                      onClick={() => setPrivacy('public')}
                      className={cn(
                        'flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-medium transition-colors cursor-pointer',
                        privacy === 'public'
                          ? 'bg-white text-[#09090b] font-semibold'
                          : 'text-white/55 hover:text-white'
                      )}
                    >
                      <KagemiIcon name="globe" size={14} /> Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrivacy('private')}
                      className={cn(
                        'flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-[13px] font-medium transition-colors cursor-pointer',
                        privacy === 'private'
                          ? 'bg-white text-[#09090b] font-semibold'
                          : 'text-white/55 hover:text-white'
                      )}
                    >
                      <Lock size={13} /> Private
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isCreating}
                  onClick={handleCreateClan}
                  className="flex h-12 w-full items-center justify-center rounded-full bg-[#f3e6cc] text-[14.5px] font-semibold text-[#161412] transition-all hover:bg-[#faf2e1] active:scale-[0.99] disabled:opacity-45 cursor-pointer"
                >
                  {isCreating ? 'Creating...' : 'Create Clan'}
                </button>
              </motion.div>
            </div>
          </AnimatePresence>,
          document.body
        )}

      <ClanEmblemModal
        isOpen={emblemModalOpen}
        onClose={() => setEmblemModalOpen(false)}
        onSelectEmblem={(url) => setAvatarUrl(url)}
        currentUrl={avatarUrl}
      />
    </div>
  );
}
