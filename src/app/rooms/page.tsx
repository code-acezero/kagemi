"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/lib/toast';
import { getDisplayName } from '@/lib/identity';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import Footer from '@/components/Anime/Footer';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { cn } from '@/lib/utils';

export interface WatchRoom {
  id: string;
  code: string;
  title: string;
  description?: string | null;
  host_id: string;
  media_id: string;
  media_type: string;
  episode_number: number;
  video_timestamp: number;
  is_playing: boolean;
  is_private: boolean;
  member_count?: number;
  created_at: string;
  updated_at?: string;
  host?: {
    username: string;
    full_name?: string;
    avatar_url: string;
    level?: number;
    frame_id?: string;
    show_level?: boolean;
  };
}

const CATEGORY_TABS = [
  { id: 'all', label: 'All Rooms' },
  { id: 'anime', label: 'Anime' },
  { id: 'donghua', label: 'Donghua' },
  { id: 'movie', label: 'Movies' },
  { id: 'drama', label: 'Drama' },
] as const;

export default function WatchRoomsHubPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [rooms, setRooms] = useState<WatchRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'all' | 'anime' | 'donghua' | 'movie' | 'drama'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [creating, setCreating] = useState(false);

  // Create form state
  const [roomTitle, setRoomTitle] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [mediaId, setMediaId] = useState('solo-leveling');
  const [mediaType, setMediaType] = useState('anime');
  const [episodeNumber, setEpisodeNumber] = useState(1);
  const [customStreamUrl, setCustomStreamUrl] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [passcode, setPasscode] = useState('');

  const fetchRooms = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('watch_rooms')
        .select(
          `id, code, title, description, host_id, media_id, media_type, episode_number, video_timestamp, is_playing, is_private, member_count, created_at, updated_at, host:profiles!watch_rooms_host_id_fkey(username, full_name, avatar_url, level, frame_id, show_level)`
        )
        .order('member_count', { ascending: false })
        .order('updated_at', { ascending: false });

      if (error) throw error;
      setRooms((data as any) || []);
    } catch (err) {
      console.error('Fetch rooms error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRooms();
    if (!supabase) return;
    const ch = supabase
      .channel('watch-rooms-hub')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'watch_rooms' },
        () => fetchRooms()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  useEffect(() => {
    if (!createModalOpen) return;
    const prevBody = document.body.style.overflow;
    const prevDoc = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevDoc;
    };
  }, [createModalOpen]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((r) => {
      if (activeFilter !== 'all' && r.media_type !== activeFilter) return false;
      if (!q) return true;
      const hostName = getDisplayName(r.host, '').toLowerCase();
      return (
        r.title.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        hostName.includes(q)
      );
    });
  }, [rooms, activeFilter, searchQuery]);

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleaned) return;
    router.push(`/rooms/${cleaned}`);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !supabase) {
      window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
      return;
    }
    if (!roomTitle.trim()) {
      toast.error('Please enter a room title.');
      return;
    }
    if (isPrivate && passcode.trim().length < 4) {
      toast.error('Passcode must be at least 4 characters.');
      return;
    }

    setCreating(true);
    const code = Math.random().toString(36).substring(2, 8).toUpperCase();

    try {
      const { data, error } = await supabase
        .from('watch_rooms')
        .insert({
          code,
          title: roomTitle.trim(),
          description: roomDesc.trim() || null,
          host_id: user.id,
          room_type: 'watch',
          media_id: mediaId.trim() || 'solo-leveling',
          media_type: mediaType,
          episode_number: Math.max(1, Number(episodeNumber) || 1),
          custom_stream_url: customStreamUrl.trim() || null,
          is_private: isPrivate,
          passcode: isPrivate ? passcode.trim() : null,
          is_live: true,
        })
        .select('id, code')
        .single();

      if (error) throw error;

      await supabase.from('room_members').upsert({
        room_id: data.id,
        user_id: user.id,
        role: 'host',
      });

      toast.success(`Watch Room created · Code ${code}`);
      setCreateModalOpen(false);
      router.push(`/rooms/${code}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create room');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#09090b] text-white font-sans safe-top">
      <div className="w-full flex-1 px-3 pt-4 pb-24 sm:px-5 md:px-6">
        {/* Clean Full-Width Header */}
        <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <KagemiIcon name="watch-party" size={56} active className="shrink-0 text-white" />
            <div className="flex flex-col justify-center">
              <h1 className="text-[28px] font-semibold leading-[1.08] tracking-tight text-white sm:text-[34px]">
                Watch Rooms
              </h1>
              <p className="mt-1 text-[13.5px] leading-none text-white/50">
                Synced playback &amp; live chat.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <form onSubmit={handleJoinByCode} className="flex items-center gap-1.5 rounded-full bg-white/[0.055] p-1 pl-3.5">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Join code..."
                maxLength={8}
                className="w-24 bg-transparent text-[13px] font-medium tracking-wider text-white placeholder-white/35 outline-none"
              />
              <button
                type="submit"
                className="h-8 rounded-full bg-white/[0.1] px-3.5 text-[12px] font-semibold text-white transition-colors hover:bg-white/[0.18] cursor-pointer"
              >
                Join
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                if (!user) {
                  window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
                  return;
                }
                setCreateModalOpen(true);
              }}
              className="flex h-10 items-center gap-2 rounded-full bg-[#f3e6cc] px-5 text-[13px] font-semibold text-[#161412] transition-transform hover:brightness-105 active:scale-95 cursor-pointer"
            >
              <KagemiIcon name="plus" size={16} strokeWidth={2.5} />
              <span>Create Room</span>
            </button>
          </div>
        </div>

        {/* Category Filter Pills + Search */}
        <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
            {CATEGORY_TABS.map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={cn(
                    'shrink-0 rounded-full px-4 py-2 text-[13px] font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-white text-[#09090b] font-semibold'
                      : 'text-white/55 hover:bg-white/[0.07] hover:text-white'
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/38">
              <KagemiIcon name="search" size={15} />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search rooms or hosts..."
              className="h-10 w-full rounded-full bg-white/[0.055] pl-10 pr-4 text-[13px] text-white placeholder-white/38 outline-none transition-colors focus:bg-white/[0.095]"
            />
          </div>
        </div>

        {/* Room Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-[208px] rounded-[28px] bg-white/[0.03]" />
            ))}
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-[30px] bg-white/[0.025] px-6 py-20 text-center">
            <KagemiIcon name="watch-party" size={46} className="text-white/25" />
            <h3 className="text-[18px] font-semibold text-white/90">
              {searchQuery ? 'No rooms matched your search' : 'No active watch rooms'}
            </h3>
            <p className="max-w-sm text-[13.5px] text-white/45">
              Create a watch party, share the room code, and enjoy shows together with live text chat.
            </p>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
                } else {
                  setCreateModalOpen(true);
                }
              }}
              className="mt-2 h-10 rounded-full bg-white px-6 text-[13px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
            >
              Start a Watch Room
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredRooms.map((room) => (
              <Link
                key={room.id}
                href={`/rooms/${room.code}`}
                className="group flex flex-col justify-between rounded-[28px] bg-white/[0.032] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/[0.06]"
              >
                <div>
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#5eead4] capitalize">
                      <KagemiIcon name="watch-party" size={16} active />
                      <span>{room.media_type} · Ep {room.episode_number || 1}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-white/45">
                      <KagemiIcon
                        name={room.is_private ? 'lock' : 'globe'}
                        size={14}
                        className={room.is_private ? 'text-[#f3e6cc]' : 'text-white/45'}
                      />
                      <span>{room.is_private ? 'Private' : 'Open'}</span>
                    </span>
                  </div>

                  <h3 className="line-clamp-1 text-[18px] font-semibold leading-snug tracking-tight text-white transition-colors group-hover:text-[#f3e6cc]">
                    {room.title}
                  </h3>
                  {room.description && (
                    <p className="mt-1 line-clamp-1 text-[13px] text-white/45">
                      {room.description}
                    </p>
                  )}

                  <div className="mt-5 flex items-center gap-3.5">
                    <div className="shrink-0 overflow-visible">
                      <ProfileAvatar profile={room.host} className="h-10 w-10 rounded-full" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-white/90">
                        {getDisplayName(room.host, 'Host')}
                      </p>
                      <p className="text-[12px] text-white/42">
                        {room.member_count || 0} watching
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between pt-2">
                  <span className="text-[12px] font-medium tracking-[0.06em] text-white/40">
                    {room.code}
                  </span>
                  <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[12.5px] font-semibold text-white/85 transition-colors group-hover:bg-white group-hover:text-[#09090b]">
                    <span>Join</span>
                    <KagemiIcon name="arrow-right" size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Portaled Create Watch Room Modal */}
      {typeof window !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {createModalOpen && (
              <div className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans overscroll-contain">
                <div className="absolute inset-0" onClick={() => setCreateModalOpen(false)} />
                <motion.form
                  onSubmit={handleCreateRoom}
                  initial={{ scale: 0.96, opacity: 0, y: 10 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.96, opacity: 0, y: 10 }}
                  transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                  className="relative z-10 w-full max-w-md space-y-4 rounded-[32px] bg-[#101015]/95 p-6 text-white shadow-[0_32px_96px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:p-7"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <KagemiIcon name="watch-party" size={28} active className="text-[#f3e6cc]" />
                      <h3 className="text-[20px] font-semibold tracking-tight">Create Watch Room</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreateModalOpen(false)}
                      aria-label="Close"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:bg-white/[0.14] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="close" size={16} />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <input
                      type="text"
                      value={roomTitle}
                      onChange={(e) => setRoomTitle(e.target.value)}
                      placeholder="Room title (e.g. Solo Leveling Watch Party)"
                      className="h-12 w-full rounded-[20px] bg-white/[0.06] px-4 text-[14px] text-white placeholder-white/35 outline-none focus:bg-white/[0.1]"
                    />
                    <input
                      type="text"
                      value={roomDesc}
                      onChange={(e) => setRoomDesc(e.target.value)}
                      placeholder="Short note (optional)"
                      className="h-11 w-full rounded-[20px] bg-white/[0.05] px-4 text-[13px] text-white placeholder-white/32 outline-none focus:bg-white/[0.09]"
                    />

                    <div className="grid grid-cols-3 gap-2.5">
                      <select
                        value={mediaType}
                        onChange={(e) => setMediaType(e.target.value)}
                        className="h-11 rounded-[18px] bg-white/[0.06] px-3 text-[13px] text-white outline-none"
                      >
                        <option value="anime" className="bg-[#121216]">Anime</option>
                        <option value="donghua" className="bg-[#121216]">Donghua</option>
                        <option value="movie" className="bg-[#121216]">Movie</option>
                        <option value="drama" className="bg-[#121216]">Drama</option>
                      </select>
                      <input
                        type="text"
                        value={mediaId}
                        onChange={(e) => setMediaId(e.target.value)}
                        placeholder="Media ID"
                        className="h-11 rounded-[18px] bg-white/[0.06] px-3 text-[13px] text-white placeholder-white/32 outline-none"
                      />
                      <input
                        type="number"
                        min={1}
                        value={episodeNumber}
                        onChange={(e) => setEpisodeNumber(Number(e.target.value))}
                        placeholder="Ep"
                        className="h-11 rounded-[18px] bg-white/[0.06] px-3 text-[13px] text-white placeholder-white/32 outline-none"
                      />
                    </div>

                    <input
                      type="url"
                      value={customStreamUrl}
                      onChange={(e) => setCustomStreamUrl(e.target.value)}
                      placeholder="Custom embed URL (optional)"
                      className="h-11 w-full rounded-[20px] bg-white/[0.05] px-4 text-[13px] text-white placeholder-white/32 outline-none focus:bg-white/[0.09]"
                    />

                    <div className="flex items-center justify-between rounded-[20px] bg-white/[0.04] px-4 py-3">
                      <div>
                        <p className="text-[13.5px] font-medium text-white">Private Room</p>
                        <p className="text-[11.5px] text-white/42">Require a passcode to enter</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsPrivate((v) => !v)}
                        className={cn(
                          'relative h-6 w-11 rounded-full transition-colors cursor-pointer',
                          isPrivate ? 'bg-[#5eead4]' : 'bg-white/[0.15]'
                        )}
                      >
                        <span
                          className={cn(
                            'absolute top-0.5 h-5 w-5 rounded-full bg-[#09090b] transition-transform',
                            isPrivate ? 'left-[22px]' : 'left-0.5'
                          )}
                        />
                      </button>
                    </div>

                    {isPrivate && (
                      <input
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Passcode (min 4 characters)"
                        className="h-11 w-full rounded-[20px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/35 outline-none focus:bg-white/[0.1]"
                      />
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={creating}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-[0.985] disabled:opacity-50 cursor-pointer"
                  >
                    {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Launch Watch Room'}
                  </button>
                </motion.form>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      <Footer compact hideAds />
    </div>
  );
}
