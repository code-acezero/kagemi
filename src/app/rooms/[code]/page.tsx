"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Crown, UserX, Copy } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { getDisplayName } from '@/lib/identity';
import { UserTitleBadge } from '@/components/ui/UserTitleBadge';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { PageSkeleton } from '@/components/UIx/SkeletonLoaders';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';

export default function WatchRoomPage() {
  const router = useRouter();
  const routeParams = useParams();
  const roomCode = String(routeParams?.code || '').toUpperCase();
  const { user } = useAuth();

  const [room, setRoom] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [inputMsg, setInputMsg] = useState('');
  const [loading, setLoading] = useState(true);
  const [sideTab, setSideTab] = useState<'chat' | 'viewers'>('chat');
  const [passcodeRequired, setPasscodeRequired] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [customStreamUrl, setCustomStreamUrl] = useState('');
  const [episodeInput, setEpisodeInput] = useState(1);

  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const hasJoinedRef = useRef(false);

  const isHost = Boolean(room && user && room.host_id === user.id);

  const scrollToBottom = () => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchMembers = useCallback(async (roomId: string) => {
    if (!supabase) return;
    const { data } = await supabase
      .from('room_members')
      .select(`*, user:profiles(id, username, full_name, avatar_url, level, frame_id, show_level, title, role, admin_title)`)
      .eq('room_id', roomId)
      .order('joined_at', { ascending: true });
    setMembers(data || []);
  }, []);

  const fetchMessages = useCallback(async (roomId: string) => {
    if (!supabase) return;
    const { data } = await supabase
      .from('room_messages')
      .select(`*, user:profiles(id, username, full_name, avatar_url, level, frame_id, show_level, title, role, admin_title)`)
      .eq('room_id', roomId)
      .order('created_at', { ascending: true })
      .limit(150);
    setMessages(data || []);
    setTimeout(scrollToBottom, 80);
  }, []);

  const joinRoomRecord = useCallback(
    async (roomData: any) => {
      if (!user || !supabase || hasJoinedRef.current) return;
      hasJoinedRef.current = true;
      await supabase.from('room_members').upsert(
        {
          room_id: roomData.id,
          user_id: user.id,
          role: roomData.host_id === user.id ? 'host' : 'viewer',
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'room_id,user_id' }
      );
      fetchMembers(roomData.id);
    },
    [user, fetchMembers]
  );

  const fetchRoomData = useCallback(async () => {
    if (!supabase || !roomCode) return;
    try {
      const { data, error } = await supabase
        .from('watch_rooms')
        .select(
          `id, code, title, description, host_id, media_id, media_type, episode_number, video_timestamp, is_playing, is_private, custom_stream_url, member_count, created_at, host:profiles!watch_rooms_host_id_fkey(id, username, full_name, avatar_url, level, frame_id, show_level)`
        )
        .ilike('code', roomCode)
        .maybeSingle();

      if (error || !data) {
        toast.error('Watch room not found');
        router.push('/rooms');
        return;
      }

      setRoom(data);
      setEpisodeInput(data.episode_number || 1);

      const needsPass = Boolean(data.is_private && data.host_id !== user?.id && !unlocked);
      setPasscodeRequired(needsPass);

      if (!needsPass) {
        await Promise.all([fetchMembers(data.id), fetchMessages(data.id)]);
        await joinRoomRecord(data);
      }
    } catch (err) {
      console.error('Load room error:', err);
    } finally {
      setLoading(false);
    }
  }, [roomCode, router, user?.id, unlocked, fetchMembers, fetchMessages, joinRoomRecord]);

  useEffect(() => {
    fetchRoomData();
  }, [fetchRoomData]);

  // Scoped Realtime Subscriptions (filtered strictly by room_id)
  useEffect(() => {
    if (!room?.id || !supabase) return;
    const ch = supabase
      .channel(`watchroom-live-${room.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'watch_rooms', filter: `id=eq.${room.id}` },
        (payload: any) => {
          if (payload.eventType === 'DELETE') {
            toast.info('The host closed this watch room.');
            router.push('/rooms');
            return;
          }
          if (payload.new) {
            setRoom((prev: any) => ({ ...prev, ...payload.new }));
            if (payload.new.episode_number) setEpisodeInput(payload.new.episode_number);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${room.id}` },
        () => fetchMembers(room.id)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${room.id}` },
        () => fetchMessages(room.id)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [room?.id, fetchMembers, fetchMessages, router]);

  const handleLeaveRoom = async () => {
    if (room?.id && user?.id && supabase && !isHost) {
      await supabase
        .from('room_members')
        .delete()
        .eq('room_id', room.id)
        .eq('user_id', user.id);
    }
    router.push('/rooms');
  };

  const handleUnlockRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !room) return;
    const { data: ok } = await supabase.rpc('verify_room_passcode', {
      p_room_code: room.code,
      p_passcode: passcodeInput.trim(),
    });
    if (ok) {
      setUnlocked(true);
      setPasscodeRequired(false);
      await Promise.all([fetchMembers(room.id), fetchMessages(room.id)]);
      await joinRoomRecord(room);
      toast.success('Joined watch room');
    } else {
      toast.error('Incorrect passcode');
    }
  };

  const handleTogglePlayback = async () => {
    if (!isHost || !room || !supabase) return;
    const nextState = !room.is_playing;
    setRoom((prev: any) => ({ ...prev, is_playing: nextState }));
    await supabase
      .from('watch_rooms')
      .update({ is_playing: nextState, updated_at: new Date().toISOString() })
      .eq('id', room.id);
  };

  const handleUpdateEpisode = async (nextEp: number) => {
    if (!isHost || !room || !supabase || nextEp < 1) return;
    setEpisodeInput(nextEp);
    setRoom((prev: any) => ({ ...prev, episode_number: nextEp }));
    await supabase
      .from('watch_rooms')
      .update({ episode_number: nextEp, updated_at: new Date().toISOString() })
      .eq('id', room.id);
    toast.success(`Switched to Episode ${nextEp}`);
  };

  const handleChangeStreamSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHost || !supabase || !room || !customStreamUrl.trim()) return;
    await supabase
      .from('watch_rooms')
      .update({ custom_stream_url: customStreamUrl.trim(), updated_at: new Date().toISOString() })
      .eq('id', room.id);
    setRoom((prev: any) => ({ ...prev, custom_stream_url: customStreamUrl.trim() }));
    setShowSourceModal(false);
    setCustomStreamUrl('');
    toast.success('Stream source updated');
  };

  const handleKickMember = async (memberUserId: string) => {
    if (!isHost || !supabase || !room) return;
    await supabase
      .from('room_members')
      .delete()
      .eq('room_id', room.id)
      .eq('user_id', memberUserId);
    setMembers((prev) => prev.filter((m) => m.user_id !== memberUserId));
    toast.success('Viewer removed');
  };

  const handleSendMessage = async (e?: React.FormEvent, customContent?: string) => {
    e?.preventDefault();
    const txt = (customContent ?? inputMsg).trim();
    if (!user || !supabase || !txt || !room) {
      if (!user) window.dispatchEvent(new CustomEvent('shadow-open-auth', { detail: { view: 'SIGN_IN' } }));
      return;
    }
    if (!customContent) setInputMsg('');
    await supabase.from('room_messages').insert({
      room_id: room.id,
      user_id: user.id,
      content: txt,
      message_type: customContent ? 'reaction' : 'chat',
    });
    setTimeout(scrollToBottom, 80);
  };

  const handleCloseRoom = async () => {
    if (!isHost || !supabase || !room) return;
    await supabase.from('watch_rooms').delete().eq('id', room.id);
    toast.success('Watch room closed');
    router.push('/rooms');
  };

  const copyRoomInvite = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/rooms/${roomCode}`);
      toast.success('Invite link copied');
    } catch {
      toast.success(`Room code: ${roomCode}`);
    }
  };

  if (loading) return <PageSkeleton />;

  if (passcodeRequired) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#09090b] p-4 font-sans text-white">
        <form
          onSubmit={handleUnlockRoom}
          className="w-full max-w-sm space-y-5 rounded-[32px] bg-white/[0.04] p-7 text-center backdrop-blur-2xl"
        >
          <KagemiIcon name="lock" size={38} active className="mx-auto text-[#f3e6cc]" />
          <div>
            <h2 className="text-[20px] font-semibold">{room?.title}</h2>
            <p className="mt-1 text-[13px] text-white/45">This private watch room requires a passcode.</p>
          </div>
          <input
            type="password"
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Enter passcode"
            autoFocus
            className="h-12 w-full rounded-[20px] bg-white/[0.07] px-4 text-center text-[15px] text-white placeholder-white/35 outline-none"
          />
          <div className="flex gap-2">
            <Link
              href="/rooms"
              className="flex h-11 flex-1 items-center justify-center rounded-full bg-white/[0.07] text-[13px] font-semibold text-white/80 hover:bg-white/[0.12]"
            >
              Back
            </Link>
            <button
              type="submit"
              className="flex h-11 flex-1 items-center justify-center rounded-full bg-white text-[13px] font-semibold text-[#09090b] cursor-pointer"
            >
              Join
            </button>
          </div>
        </form>
      </div>
    );
  }

  const videoSrc = room?.custom_stream_url
    ? room.custom_stream_url
    : `https://vidsrc.to/embed/${room?.media_type || 'anime'}/${room?.media_id || '1'}`;

  const quickReactions = ['🔥', '😂', '👏', '❤️', '🍿', '⚡'];

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#09090b] text-white font-sans safe-top">
      {/* Slim Translucent Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-[#09090b]/85 px-4 py-3 backdrop-blur-xl sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={handleLeaveRoom}
            aria-label="Back to watch rooms"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white cursor-pointer"
          >
            <KagemiIcon name="chevron-left" size={18} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[17px] font-semibold leading-tight text-white">
                {room?.title}
              </h1>
              <span className="hidden shrink-0 text-[11.5px] font-medium text-[#5eead4] sm:inline">
                {members.length} watching
              </span>
            </div>
            <p className="truncate text-[11.5px] text-white/42">
              Hosted by {getDisplayName(room?.host, 'Host')} · Ep {room?.episode_number || 1} · {roomCode}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={copyRoomInvite}
            className="flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[12px] font-semibold text-white/85 transition-colors hover:bg-white/[0.12] cursor-pointer"
          >
            <Copy size={13} />
            <span className="hidden sm:inline">Invite</span>
          </button>

          {isHost && (
            <>
              <button
                type="button"
                onClick={() => setShowSourceModal(true)}
                className="flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-[12px] font-semibold text-white/85 transition-colors hover:bg-white/[0.12] cursor-pointer"
              >
                <KagemiIcon name="tv" size={14} />
                <span className="hidden sm:inline">Source</span>
              </button>
              <button
                type="button"
                onClick={handleCloseRoom}
                className="flex h-9 items-center gap-1.5 rounded-full bg-rose-500/15 px-3.5 text-[12px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 cursor-pointer"
              >
                <KagemiIcon name="trash" size={14} />
                <span className="hidden sm:inline">Close</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Split Video + Text Chat / Viewers */}
      <main className="flex w-full flex-1 flex-col gap-4 px-3 pt-2 pb-10 sm:px-5 lg:flex-row">
        {/* Video Stage + Host Controls */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-[28px] bg-black shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
            <iframe
              src={videoSrc}
              className="h-full w-full border-0"
              allowFullScreen
              allow="autoplay; fullscreen"
            />
          </div>

          {/* Minimal Sync Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-white/[0.03] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="text-[13px] font-medium text-white/75 capitalize">
                {room?.media_type} · Episode {room?.episode_number || 1}
              </span>
              <span className="text-[12px] font-medium text-[#5eead4]">
                {room?.is_playing ? 'Host playing' : 'Host paused'}
              </span>
            </div>

            {isHost && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleUpdateEpisode(episodeInput - 1)}
                  disabled={episodeInput <= 1}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07] text-white/80 hover:bg-white/[0.14] disabled:opacity-35 cursor-pointer"
                  aria-label="Previous episode"
                >
                  <KagemiIcon name="minus" size={14} />
                </button>
                <span className="min-w-[44px] text-center text-[12.5px] font-semibold text-white">
                  Ep {episodeInput}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdateEpisode(episodeInput + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07] text-white/80 hover:bg-white/[0.14] cursor-pointer"
                  aria-label="Next episode"
                >
                  <KagemiIcon name="plus" size={14} />
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlayback}
                  className="ml-1 flex h-8 items-center gap-1.5 rounded-full bg-white px-4 text-[12px] font-semibold text-[#09090b] cursor-pointer"
                >
                  <KagemiIcon name={room?.is_playing ? 'pause' : 'play'} size={13} active />
                  <span>{room?.is_playing ? 'Pause' : 'Play'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Text Chat & Viewers Panel */}
        <aside className="flex h-[56vh] w-full flex-col overflow-hidden rounded-[30px] bg-white/[0.03] lg:h-[calc(100dvh-104px)] lg:w-[360px] lg:shrink-0">
          <div className="flex shrink-0 items-center gap-1.5 p-3 pb-2">
            <button
              type="button"
              onClick={() => setSideTab('chat')}
              className={cn(
                'flex-1 rounded-full py-2 text-[12.5px] font-semibold transition-colors cursor-pointer',
                sideTab === 'chat' ? 'bg-white text-[#09090b]' : 'text-white/55 hover:text-white'
              )}
            >
              Chat ({messages.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab('viewers')}
              className={cn(
                'flex-1 rounded-full py-2 text-[12.5px] font-semibold transition-colors cursor-pointer',
                sideTab === 'viewers' ? 'bg-white text-[#09090b]' : 'text-white/55 hover:text-white'
              )}
            >
              Viewers ({members.length})
            </button>
          </div>

          {sideTab === 'chat' ? (
            <>
              <div
                className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-2 custom-scrollbar"
                style={{
                  maskImage: 'linear-gradient(to bottom, transparent 0px, black 18px, black calc(100% - 20px), transparent 100%)',
                  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0px, black 18px, black calc(100% - 20px), transparent 100%)',
                }}
              >
                {messages.length === 0 ? (
                  <div className="py-12 text-center text-[13px] text-white/38">
                    Say hi to the watch party!
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div key={msg.id} className="flex items-start gap-2.5">
                      <ProfileAvatar profile={msg.user} className="mt-0.5 h-7 w-7 shrink-0 rounded-full" />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-[12px] font-semibold text-white/88">
                          <span className="truncate">{getDisplayName(msg.user, 'Viewer')}</span>
                          <UserTitleBadge user={msg.user} />
                        </p>
                        <p
                          className={cn(
                            'mt-0.5 break-words text-[13.5px] leading-snug text-white/75',
                            msg.message_type === 'reaction' && 'text-[22px]'
                          )}
                        >
                          {msg.content}
                        </p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={chatBottomRef} />
              </div>

              <div className="flex items-center justify-between px-4 py-1.5">
                {quickReactions.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleSendMessage(undefined, emoji)}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[16px] transition-transform hover:scale-125 hover:bg-white/[0.08] cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSendMessage} className="flex items-center gap-2 p-3 pt-1">
                <input
                  type="text"
                  value={inputMsg}
                  onChange={(e) => setInputMsg(e.target.value)}
                  placeholder={user ? 'Say something...' : 'Sign in to chat'}
                  className="h-10 flex-1 rounded-full bg-white/[0.06] px-4 text-[13px] text-white placeholder-white/35 outline-none focus:bg-white/[0.1]"
                />
                <button
                  type="submit"
                  aria-label="Send"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#09090b] transition-transform active:scale-95 cursor-pointer"
                >
                  <KagemiIcon name="send" size={16} active />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 py-2 custom-scrollbar">
              {members.map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between gap-3 rounded-[18px] bg-white/[0.035] px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ProfileAvatar profile={m.user} className="h-9 w-9 shrink-0 rounded-full" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-white">
                        <span className="truncate">{getDisplayName(m.user, 'Viewer')}</span>
                        {m.role === 'host' && <Crown size={12} className="shrink-0 text-[#f3e6cc]" />}
                      </p>
                      <UserTitleBadge user={m.user} />
                    </div>
                  </div>
                  {isHost && m.user_id !== user?.id && (
                    <button
                      type="button"
                      onClick={() => handleKickMember(m.user_id)}
                      aria-label="Remove viewer"
                      className="rounded-full bg-rose-500/15 p-1.5 text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                    >
                      <UserX size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      </main>

      {/* Portaled Change Stream Source Modal */}
      {typeof window !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showSourceModal && (
              <div className="fixed inset-0 z-[100020] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans">
                <div className="absolute inset-0" onClick={() => setShowSourceModal(false)} />
                <motion.form
                  onSubmit={handleChangeStreamSource}
                  initial={{ scale: 0.96, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  className="relative z-10 w-full max-w-md space-y-4 rounded-[28px] bg-[#121218]/95 p-6 text-white shadow-2xl"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-[17px] font-semibold">Change Stream Source</h3>
                    <button
                      type="button"
                      onClick={() => setShowSourceModal(false)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="close" size={14} />
                    </button>
                  </div>
                  <input
                    type="url"
                    value={customStreamUrl}
                    onChange={(e) => setCustomStreamUrl(e.target.value)}
                    placeholder="https://... embed URL"
                    required
                    className="h-11 w-full rounded-[18px] bg-white/[0.06] px-4 text-[13.5px] text-white placeholder-white/35 outline-none"
                  />
                  <button
                    type="submit"
                    className="flex h-11 w-full items-center justify-center rounded-full bg-white text-[13.5px] font-semibold text-[#09090b] cursor-pointer"
                  >
                    Update stream
                  </button>
                </motion.form>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
