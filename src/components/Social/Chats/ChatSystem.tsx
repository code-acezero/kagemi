"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Image as ImageIcon, Smile, CornerUpLeft, Pencil, Copy } from 'lucide-react';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import ClanAvatar from '@/components/Social/Clans/ClanAvatar';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/lib/toast';
import { format, formatDistanceToNow, isToday, isYesterday, isSameDay } from 'date-fns';
import { ImageAPI } from '@/lib/api';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import AuthModal from '@/components/Auth/AuthModal';
import { RoleTitleBadge } from '@/components/ui/RoleTitleBadge';
import { UserTitleBadge, getUserTitle } from '@/components/ui/UserTitleBadge';
import { getDisplayName } from '@/lib/identity';
import { useMentions } from '@/hooks/useMentions';
import MentionDropdown from '@/components/ui/MentionDropdown';
import { cn } from '@/lib/utils';
import { playGummyPop, playGummyTap } from '@/lib/audioManager';

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  image_url?: string;
  audio_url?: string;
  gif_url?: string;
  created_at: string;
  updated_at?: string;
  edited_at?: string | null;
  is_deleted?: boolean;
  reply_to_id?: string | null;
  reply_to_message?: any;
  reactions?: Record<string, string[]>;
  sender?: {
    username: string;
    full_name?: string;
    avatar_url: string;
    frame_id?: string;
    level?: number;
    show_level?: boolean;
    role?: string;
    admin_title?: string;
  };
}

function VoiceMessagePlayer({ audioUrl, isMe }: { audioUrl: string; isMe: boolean }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([40, 75, 55, 90, 60, 85, 45, 100, 70, 50, 80, 65, 95, 40, 60, 30]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(audioUrl);
    audioRef.current = audio;

    let isMounted = true;

    const analyzeAudio = async () => {
      try {
        const response = await fetch(audioUrl);
        const arrayBuffer = await response.arrayBuffer();
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const audioCtx = new AudioCtx();
        try {
          const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

          if (isMounted) {
            const exactDur = audioBuffer.duration;
            if (exactDur && !isNaN(exactDur) && isFinite(exactDur)) {
              setDuration(exactDur);
            }

            const channelData = audioBuffer.getChannelData(0);
            const samplesPerBar = Math.floor(channelData.length / 16);
            const peaks: number[] = [];

            for (let i = 0; i < 16; i++) {
              const start = i * samplesPerBar;
              let sum = 0;
              for (let j = start; j < start + samplesPerBar && j < channelData.length; j++) {
                sum += Math.abs(channelData[j]);
              }
              const avg = sum / (samplesPerBar || 1);
              const heightPct = Math.max(15, Math.min(100, Math.round(avg * 400)));
              peaks.push(heightPct);
            }

            if (peaks.length === 16 && peaks.some(p => p > 15)) {
              setWaveformPeaks(peaks);
            }
          }
        } finally {
          audioCtx.close().catch(() => {});
        }
      } catch (err) {
        audio.addEventListener('loadedmetadata', () => {
          if (!isMounted) return;
          if (audio.duration === Infinity) {
            audio.currentTime = 1e101;
            audio.ontimeupdate = () => {
              audio.ontimeupdate = null;
              if (isMounted && audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
                setDuration(audio.duration);
              }
              audio.currentTime = 0;
            };
          } else if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
            setDuration(audio.duration);
          }
        });
      }
    };

    analyzeAudio();

    audio.ontimeupdate = () => {
      if (isMounted) setCurrentTime(audio.currentTime);
    };

    audio.onended = () => {
      if (isMounted) {
        setIsPlaying(false);
        setCurrentTime(0);
      }
    };

    return () => {
      isMounted = false;
      audio.pause();
      audio.src = '';
    };
  }, [audioUrl]);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const formatSecs = (sec: number) => {
    if (!sec || isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progress = duration > 0 ? (currentTime / duration) : 0;

  return (
    <div
      className={cn(
        'flex max-w-[260px] select-none items-center gap-3 rounded-[22px] px-3.5 py-2.5',
        isMe ? 'bg-white text-[#09090b]' : 'bg-white/[0.08] text-white'
      )}
    >
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 cursor-pointer',
          isMe
            ? 'bg-[#09090b] text-white hover:bg-[#1f1f26]'
            : 'bg-white text-[#09090b] hover:bg-white/90'
        )}
      >
        {isPlaying ? (
          <KagemiIcon name="pause" size={14} active />
        ) : (
          <KagemiIcon name="play" size={14} active className="ml-0.5" />
        )}
      </button>

      <div className="flex min-w-[126px] flex-1 flex-col justify-center gap-1.5">
        <div className="flex h-6 items-center gap-[3px]">
          {waveformPeaks.map((h, i) => {
            const barProgress = i / waveformPeaks.length;
            const isPlayed = barProgress <= progress;
            return (
              <div
                key={i}
                className={cn(
                  'flex-1 rounded-full transition-colors duration-150',
                  isPlayed
                    ? isMe
                      ? 'bg-[#0d9488]'
                      : 'bg-[#5eead4]'
                    : isMe
                      ? 'bg-[#09090b]/20'
                      : 'bg-white/22'
                )}
                style={{ height: `${h}%` }}
              />
            );
          })}
        </div>

        <div
          className={cn(
            'flex items-center justify-between text-[10.5px] font-medium tabular-nums',
            isMe ? 'text-[#09090b]/55' : 'text-white/50'
          )}
        >
          <span>{formatSecs(currentTime)}</span>
          <span>{formatSecs(duration)}</span>
        </div>
      </div>
    </div>
  );
}

function SharedMediaCard({ data, isMe }: { data: any; isMe: boolean }) {
  const router = useRouter();
  if (!data) return null;

  const isPost = data.kind === 'post' || data.type === 'POST';

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isPost && data.url) {
      router.push(data.url);
    } else if (data.url) {
      router.push(data.url);
    } else if (data.animeId) {
      router.push(`/watch/${data.animeId}`);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'group my-1 flex w-full max-w-sm items-center gap-3 rounded-[22px] p-2.5 text-left transition-colors cursor-pointer',
        isMe
          ? 'bg-white/[0.12] text-white hover:bg-white/[0.16]'
          : 'bg-white/[0.06] text-white hover:bg-white/[0.1]'
      )}
    >
      {data.poster ? (
        <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-[14px] bg-black/50">
          <img
            src={data.poster}
            alt={data.title || ''}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        </div>
      ) : (
        <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white/[0.07] text-[#f3e6cc]">
          <KagemiIcon name="message" size={18} />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <span className="mb-0.5 block text-[10.5px] font-medium text-[#5eead4]">
          {isPost ? 'Shared post' : 'Shared anime'}
        </span>
        <h4 className="truncate text-[13.5px] font-semibold text-white transition-colors group-hover:text-[#f3e6cc]">
          {data.title || 'View Content'}
        </h4>
        {data.synopsis && (
          <p className="mt-0.5 line-clamp-1 text-[11.5px] text-white/48">
            {data.synopsis}
          </p>
        )}
        <span className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/75 group-hover:text-white">
          <span>{isPost ? 'Open post' : 'Watch now'}</span>
          <KagemiIcon name="chevron-right" size={12} />
        </span>
      </div>
    </button>
  );
}

export default function ChatSystem() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const chatIdParam = searchParams.get('chatId') || searchParams.get('id');
  const userIdParam = searchParams.get('userId') || searchParams.get('user');

  const { user, profile: rawProfile } = useAuth();
  const profile = rawProfile as any;
  const effectiveRole = profile?.role || user?.user_metadata?.role || (user as any)?.role || 'user';
  const isLeaderOrStaff = effectiveRole === 'admin' || effectiveRole === 'moderator' || profile?.username === 'Ace_Zero' || profile?.username === 'azim3070334';

  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConv, setActiveConv] = useState<any>(null);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(chatIdParam || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMsg, setInputMsg] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [searchFilter, setSearchFilter] = useState('');
  const [inboxFilter, setInboxFilter] = useState<'all' | 'unread' | 'clans'>('all');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [searchUserQuery, setSearchUserQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // In-memory Message Cache for 0ms Instant Conversation Switching
  const messagesCacheRef = useRef<Record<string, ChatMessage[]>>({});
  const activeConvRef = useRef<any>(activeConv);
  useEffect(() => { activeConvRef.current = activeConv; }, [activeConv]);

  // Liked Messages Set (Instagram Double-Tap Hearts)
  const [likedMessageIds, setLikedMessageIds] = useState<Set<string>>(() => new Set());

  // Realtime Presence State
  const [activeUsers, setActiveUsers] = useState<Record<string, any>>({});
  const [typingUsers, setTypingUsers] = useState<Record<string, boolean>>({});
  const [chatChannel, setChatChannel] = useState<any>(null);
  const [showOptions, setShowOptions] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(event.target as Node)) {
        setShowOptions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const [uploadingImage, setUploadingImage] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveWaveform, setLiveWaveform] = useState<number[]>([30, 45, 25, 60, 40, 80, 35, 70, 30, 65, 40, 50, 30, 55, 25, 40]);
  const timerRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const audioPreviewUrl = useMemo(
    () => (audioBlob ? URL.createObjectURL(audioBlob) : null),
    [audioBlob]
  );
  useEffect(() => {
    return () => {
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);
  const mediaRecorderRef = useRef<any>(null);

  // Message Actions & Reply State
  const [replyingTo, setReplyingTo] = useState<any | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [openMsgMenuId, setOpenMsgMenuId] = useState<string | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<any | null>(null);

  useEffect(() => {
    const handleGlobalClick = () => {
      setOpenMsgMenuId(null);
    };
    if (openMsgMenuId) {
      document.addEventListener('click', handleGlobalClick);
    }
    return () => {
      document.removeEventListener('click', handleGlobalClick);
    };
  }, [openMsgMenuId]);

  const [showGifTray, setShowGifTray] = useState(false);
  const [gifQuery, setGifQuery] = useState('anime');
  const [gifResults, setGifResults] = useState<Array<{id: string; url: string; preview: string}>>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const TENOR_KEY = 'LIVDSRZULELA';

  const fetchGifs = useCallback(async (query: string) => {
    setGifLoading(true);
    try {
      const endpoint = query.trim()
        ? `https://g.tenor.com/v1/search?q=${encodeURIComponent(query)}&key=${TENOR_KEY}&limit=16`
        : `https://g.tenor.com/v1/trending?key=${TENOR_KEY}&limit=16`;
      const res = await fetch(endpoint);
      const json = await res.json();
      setGifResults((json.results || []).map((g: any) => ({
        id: g.id,
        url: g.media[0].gif.url,
        preview: g.media[0].tinygif.url,
      })));
    } catch {
      setGifResults([]);
    } finally {
      setGifLoading(false);
    }
  }, []);

  const {
    mentionState,
    handleKeyDown: handleMentionKeyDown,
    insertMention,
  } = useMentions(inputMsg, (username) => {
    setInputMsg(insertMention(username));
  });

  // Mark Conversation As Read
  const markAsRead = useCallback(async (convId: string) => {
    if (!user || !supabase || !convId) return;
    try {
      const now = new Date().toISOString();
      await supabase
        .from('chat_participants')
        .update({ last_read_at: now })
        .eq('conversation_id', convId)
        .eq('user_id', user.id);

      setConversations(prev => prev.map(c => {
        if (c.id === convId) {
          return { ...c, unread_count: 0, participant_last_read: now };
        }
        return c;
      }));
    } catch (e) {
      console.error('Error marking conversation as read:', e);
    }
  }, [user]);

  // Fast Select Conversation (Instant 0ms Switch)
  const handleSelectConv = useCallback((conv: any) => {
    playGummyTap();
    setActiveConv(conv);
    const targetId = conv?.id || null;
    setSelectedChatId(targetId);

    if (conv) {
      markAsRead(conv.id);
      // Immediately render cached messages if present!
      if (messagesCacheRef.current[conv.id]) {
        setMessages(messagesCacheRef.current[conv.id]);
      }
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `/messages?chatId=${conv.id}`);
      }
    } else if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/messages');
    }
  }, [markAsRead]);

  // 1. Fetch User Conversations with Real Unread Counts, Pin & Mute State
  const fetchConversations = useCallback(async () => {
    if (!user || !supabase) return;
    try {
      const { data, error } = await supabase
        .from('chat_participants')
        .select(`
          conversation_id,
          last_read_at,
          is_muted,
          is_pinned,
          last_cleared_at,
          conversation:chat_conversations(
            id,
            type,
            clan_id,
            last_message_preview,
            updated_at,
            created_at,
            clan:clans(id, name, avatar_url, level),
            participants:chat_participants(
              last_read_at,
              user:profiles(id, username, full_name, avatar_url, last_seen_at, frame_id, level, show_level, title, role, admin_title)
            )
          )
        `)
        .eq('user_id', user.id);

      if (error) throw error;

      const rawConvs = (data || []).map((p: any) => {
        const conv = p.conversation;
        if (conv) {
          conv.participant_last_read = p.last_read_at;
          conv.is_muted = Boolean(p.is_muted);
          conv.is_pinned = Boolean(p.is_pinned);
          conv.last_cleared_at = p.last_cleared_at || null;
          conv.unread_count = 0;
        }
        return conv;
      }).filter(Boolean).sort((a: any, b: any) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime();
      });

      // Real unread count calculation per conversation (batch single query)
      const convIds = rawConvs.map((c: any) => c.id);
      if (convIds.length > 0) {
        const { data: recentIncoming } = await supabase
          .from('chat_messages')
          .select('conversation_id, sender_id, created_at')
          .in('conversation_id', convIds)
          .neq('sender_id', user.id)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false })
          .limit(300);

        if (recentIncoming && recentIncoming.length > 0) {
          const unreadMap: Record<string, number> = {};
          const readMap: Record<string, number> = {};
          for (const c of rawConvs) {
            readMap[c.id] = c.participant_last_read ? new Date(c.participant_last_read).getTime() : 0;
          }
          for (const m of recentIncoming) {
            const msgTime = new Date(m.created_at).getTime();
            if (msgTime > (readMap[m.conversation_id] || 0)) {
              unreadMap[m.conversation_id] = (unreadMap[m.conversation_id] || 0) + 1;
            }
          }
          for (const c of rawConvs) {
            c.unread_count = unreadMap[c.id] || 0;
          }
        }
      }

      // Deduplicate direct conversations by other user ID
      const uniqueConvs: any[] = [];
      const seenDirectUserIds = new Set<string>();

      for (const conv of rawConvs) {
        if (conv.type === 'direct') {
          const otherUser = conv.participants?.find((p: any) => p.user?.id !== user.id)?.user;
          const targetId = otherUser?.id || otherUser?.username;
          if (targetId) {
            if (seenDirectUserIds.has(targetId) && conv.id !== selectedChatId) {
              continue;
            }
            seenDirectUserIds.add(targetId);
          }
        }
        uniqueConvs.push(conv);
      }

      let convs = uniqueConvs;

      // If chatIdParam is specified in URL but missing from user's current conv list (e.g. newly created)
      const targetChatId = selectedChatId || chatIdParam;
      if (targetChatId && !convs.some((c: any) => c.id === targetChatId)) {
        const { data: targetConv } = await supabase
          .from('chat_conversations')
          .select(`
            id,
            type,
            clan_id,
            last_message_preview,
            updated_at,
            created_at,
            clan:clans(name, avatar_url, level),
            participants:chat_participants(
              user:profiles(id, username, full_name, avatar_url, last_seen_at, frame_id, level, show_level, title, role, admin_title)
            )
          `)
          .eq('id', targetChatId)
          .maybeSingle();

        if (targetConv) {
          convs.unshift(targetConv);
        }
      }

      setConversations(convs);

      // Auto-select on initial load
      if (!activeConvRef.current && convs.length > 0) {
        if (targetChatId) {
          const match = convs.find((c: any) => c.id === targetChatId);
          if (match) {
            setActiveConv(match);
            setSelectedChatId(match.id);
          }
        } else if (userIdParam) {
          const match = convs.find((c: any) => {
            if (c.type !== 'direct') return false;
            const otherUser = c.participants?.find((p: any) => p?.user && p.user.id !== user.id)?.user;
            return otherUser?.id === userIdParam || otherUser?.username?.toLowerCase() === userIdParam.toLowerCase();
          });
          if (match) {
            setActiveConv(match);
            setSelectedChatId(match.id);
          }
        } else if (typeof window !== 'undefined' && window.innerWidth >= 768) {
          setActiveConv(convs[0]);
          setSelectedChatId(convs[0].id);
        }
      }
    } catch (err: any) {
      console.error('Fetch convs error:', err?.message || err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, chatIdParam, userIdParam, selectedChatId]);

  // 2. Fetch Messages with In-Memory Caching (Zero Stutter!)
  const fetchMessages = useCallback(async (targetId?: string) => {
    const convId = targetId || activeConvRef.current?.id;
    if (!convId || !supabase) return;

    // Check cache first for 0ms instant display
    if (messagesCacheRef.current[convId] && messagesCacheRef.current[convId].length > 0) {
      setMessages(messagesCacheRef.current[convId]);
    }

    try {
      const clearedAt = activeConvRef.current?.last_cleared_at || null;
      let msgQuery = supabase
        .from('chat_messages')
        .select(`*, sender:profiles(id, username, full_name, avatar_url, frame_id, level, show_level, title, role, admin_title)`)
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true });
      if (clearedAt) {
        msgQuery = msgQuery.gt('created_at', clearedAt);
      }
      let { data, error } = await msgQuery;

      if (error) {
        console.warn('Primary fetch messages error, fallback select:', error.message);
        const fallback = await supabase
          .from('chat_messages')
          .select('*')
          .eq('conversation_id', convId)
          .order('created_at', { ascending: true });
        data = fallback.data;
      }

      const loaded = data || [];
      messagesCacheRef.current[convId] = loaded;

      if (activeConvRef.current?.id === convId) {
        setMessages(loaded);
      }
      markAsRead(convId);
    } catch (err) {
      console.error('Fetch messages error:', err);
    }
  }, [markAsRead]);

  // Initial Load
  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // Active Chat Subscription & Presence
  useEffect(() => {
    const activeId = activeConv?.id;
    if (!activeId || !supabase) return;

    // Show cached messages instantly!
    if (messagesCacheRef.current[activeId]) {
      setMessages(messagesCacheRef.current[activeId]);
    } else {
      setMessages([]);
    }

    fetchMessages(activeId);

    const channel = supabase.channel(`chat-${activeId}`);
    setChatChannel(channel);

    channel
      .on('presence', { event: 'sync' }, () => {
        const newState = channel.presenceState();
        const online: Record<string, any> = {};
        const typing: Record<string, boolean> = {};
        
        for (const id in newState) {
          // @ts-ignore
          const presences = newState[id] as any[];
          if (presences && presences.length > 0) {
            const p = presences[0];
            if (p?.user_id && p.user_id !== user?.id) {
              online[p.user_id] = p;
              if (p.typing) typing[p.user_id] = true;
            }
          }
        }
        setActiveUsers(online);
        setTypingUsers(typing);
      })
      .on(
        'broadcast',
        { event: 'new_message' },
        ({ payload }: { payload: any }) => {
          if (payload && payload.conversation_id === activeId) {
            setMessages(prev => {
              if (prev.some(m => m.id === payload.id)) return prev;
              const next = [...prev, payload];
              messagesCacheRef.current[activeId] = next;
              return next;
            });
            markAsRead(activeId);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'message_reaction' },
        ({ payload }: { payload: any }) => {
          if (payload?.messageId) {
            setLikedMessageIds(prev => {
              const next = new Set(prev);
              if (payload.liked) next.add(payload.messageId);
              else next.delete(payload.messageId);
              return next;
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${activeId}` },
        (payload: any) => {
          // Only fetch if incoming message is from another sender to avoid overwriting optimistic updates
          if (payload.new && payload.new.sender_id !== user?.id) {
            fetchMessages(activeId);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${activeId}` },
        (payload: any) => {
          if (!payload.new) return;
          setMessages(prev => {
            const next = prev.map(m => m.id === payload.new.id ? { ...m, ...payload.new } : m);
            messagesCacheRef.current[activeId] = next;
            return next;
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${activeId}` },
        (payload: any) => {
          if (!payload.old?.id) return;
          setMessages(prev => {
            const next = prev.filter(m => m.id !== payload.old.id);
            messagesCacheRef.current[activeId] = next;
            return next;
          });
        }
      )
      .subscribe(async (status: any) => {
        if (status === 'SUBSCRIBED' && user) {
          try {
            await channel.track({
              user_id: user.id,
              username: user.user_metadata?.username,
              typing: false,
              online_at: new Date().toISOString()
            });
          } catch {}
        }
      });

    return () => {
      try { channel.untrack(); } catch {}
      supabase.removeChannel(channel);
      setChatChannel(null);
    };
  }, [activeConv?.id, fetchMessages, markAsRead, user]);

  // Auto Scroll
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Typing Indicator Tracker
  useEffect(() => {
    if (!chatChannel || !user) return;
    const handleTyping = setTimeout(async () => {
      await chatChannel.track({
        user_id: user.id,
        username: user.user_metadata?.username,
        typing: inputMsg.trim().length > 0,
        online_at: new Date().toISOString()
      });
    }, 250);
    return () => clearTimeout(handleTyping);
  }, [inputMsg, chatChannel, user]);

  // Audio Upload Helper
  const uploadAudio = async (blob: Blob): Promise<string> => {
    if (!supabase || !user) throw new Error('Auth required');
    const fileExt = blob.type.includes('mp4') ? 'mp4' : 'webm';
    const fileName = `voice_${user.id}_${Date.now()}.${fileExt}`;
    const filePath = `voice-messages/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('chat-attachments')
      .upload(filePath, blob, { contentType: blob.type, upsert: true });

    if (uploadError) {
      console.warn('Storage upload fallback, attempting direct upload:', uploadError.message);
    }

    const { data: { publicUrl } } = supabase.storage
      .from('chat-attachments')
      .getPublicUrl(filePath);

    return publicUrl;
  };

  // Persisted Heart Reaction (stored in chat_messages.reactions JSONB + realtime broadcast)
  const handleHeartReaction = useCallback(async (msgId: string) => {
    if (!user || !supabase || msgId.startsWith('temp-')) return;
    playGummyPop(0.3);

    const target = messages.find(m => m.id === msgId);
    const currentMap: Record<string, string[]> = { ...(target?.reactions || {}) };
    const existing = Array.isArray(currentMap['❤️']) ? [...currentMap['❤️']] : [];
    const hasReacted = existing.includes(user.id);
    const nextList = hasReacted ? existing.filter(id => id !== user.id) : [...existing, user.id];

    if (nextList.length > 0) currentMap['❤️'] = nextList;
    else delete currentMap['❤️'];

    // Optimistic update
    setLikedMessageIds(prev => {
      const next = new Set(prev);
      if (!hasReacted) next.add(msgId);
      else next.delete(msgId);
      return next;
    });
    setMessages(prev => {
      const next = prev.map(m => m.id === msgId ? { ...m, reactions: currentMap } : m);
      if (activeConvRef.current?.id) messagesCacheRef.current[activeConvRef.current.id] = next;
      return next;
    });

    if (chatChannel) {
      chatChannel.send({
        type: 'broadcast',
        event: 'message_reaction',
        payload: { messageId: msgId, liked: !hasReacted }
      });
    }

    try {
      await supabase
        .from('chat_messages')
        .update({ reactions: currentMap, updated_at: new Date().toISOString() })
        .eq('id', msgId);
    } catch (err) {
      console.error('Reaction persist error:', err);
    }
  }, [chatChannel, messages, user]);

  // Instant Send Heart Message (Instagram Heart Button)
  const sendHeartMessage = useCallback(() => {
    handleSendMessage(undefined, undefined, '❤️');
  }, [activeConv, user]);

  // Alpha AI Auto Response Trigger
  const triggerAlphaResponse = useCallback(async (currentConvId: string, lastUserMessage: string) => {
    setTypingUsers(prev => ({ ...prev, '5d38da6e-b568-4499-ab67-f588354add5d': true }));

    setTimeout(async () => {
      try {
        const { data: recentMsgs } = await supabase
          .from('chat_messages')
          .select('*')
          .eq('conversation_id', currentConvId)
          .order('created_at', { ascending: true })
          .limit(20);

        const history = (recentMsgs || []).map((m: any) => ({
          role: m.sender_id === '5d38da6e-b568-4499-ab67-f588354add5d' ? 'model' : 'user',
          parts: [{ text: m.content || (m.image_url ? '[Sent an image]' : m.audio_url ? '[Sent a voice message]' : '[Sent a media file]') }]
        }));

        const currentUsername = profile?.username || user?.user_metadata?.username || 'Ace_Zero';
        const currentTitle = getUserTitle(profile);

        const res = await fetch('/api/alpha', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: history,
            context: {
              userId: user?.id,
              username: currentUsername,
              userName: currentUsername,
              role: effectiveRole,
              userRole: effectiveRole,
              adminTitle: currentTitle,
              url: typeof window !== 'undefined' ? window.location.href : '/messages'
            }
          })
        });

        const data = await res.json();
        if (data.reply) {
          let cleanContent = (data.reply as string).replace(/\[state:\s*[^\]]+\]/gi, '').trim();

          const alphaMsgPayload: any = {
            conversation_id: currentConvId,
            sender_id: '5d38da6e-b568-4499-ab67-f588354add5d',
            content: cleanContent,
          };

          const { data: insertedAlphaMsg } = await supabase
            .from('chat_messages')
            .insert(alphaMsgPayload)
            .select(`*, sender:profiles(*)`)
            .maybeSingle();

          if (insertedAlphaMsg) {
            setMessages(prev => {
              if (prev.some(m => m.id === insertedAlphaMsg.id)) return prev;
              const next = [...prev, insertedAlphaMsg];
              messagesCacheRef.current[currentConvId] = next;
              return next;
            });

            if (chatChannel) {
              chatChannel.send({
                type: 'broadcast',
                event: 'new_message',
                payload: insertedAlphaMsg
              });
            }

            setConversations(prev => prev.map(c => {
              if (c.id === currentConvId) {
                return { ...c, last_message_preview: cleanContent, updated_at: new Date().toISOString() };
              }
              return c;
            }));
          }
        }
      } catch (e) {
        console.error('Alpha AI trigger error:', e);
      } finally {
        setTypingUsers(prev => {
          const next = { ...prev };
          delete next['5d38da6e-b568-4499-ab67-f588354add5d'];
          return next;
        });
      }
    }, 700);
  }, [profile, user, effectiveRole, chatChannel]);

  // Optimistic Instant Message Send (Zero Reloads, Zero Delay!)
  const handleSendMessage = async (e?: React.FormEvent, gifUrl?: string, overrideTxt?: string) => {
    e?.preventDefault();
    if (!user || !supabase || !activeConv) return;

    const currentConvId = activeConv.id;
    const txt = (overrideTxt || inputMsg).trim();
    const img = imageUrl;
    const targetEditId = editingMessageId;
    const currentReplyObj = replyingTo ? {
      id: replyingTo.id,
      username: replyingTo.sender?.username || 'User',
      content: replyingTo.content || (replyingTo.image_url ? '[Image]' : replyingTo.audio_url ? '[Voice]' : '[Media]')
    } : null;

    if (!txt && !img && !audioBlob && !gifUrl) return;

    playGummyPop(0.2);

    // Reset inputs immediately
    setInputMsg('');
    setImageUrl('');
    setAudioBlob(null);
    setReplyingTo(null);
    setEditingMessageId(null);

    // If Editing Existing Message
    if (targetEditId) {
      const nowIso = new Date().toISOString();
      setMessages(prev => {
        const next = prev.map(m => m.id === targetEditId ? { ...m, content: txt, edited_at: nowIso, updated_at: nowIso } : m);
        messagesCacheRef.current[currentConvId] = next;
        return next;
      });
      try {
        const { error: editErr } = await supabase
          .from('chat_messages')
          .update({
            content: txt,
            edited_at: nowIso,
            updated_at: nowIso
          })
          .eq('id', targetEditId)
          .eq('sender_id', user.id);
        if (editErr) throw editErr;
        toast.success('Message updated');
      } catch (err) {
        toast.error('Failed to update message');
        fetchMessages(currentConvId);
      }
      return;
    }

    // 1. Optimistic Message Insertion (Instant 0ms Screen Display)
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      conversation_id: currentConvId,
      sender_id: user.id,
      content: txt,
      image_url: img || undefined,
      gif_url: gifUrl || undefined,
      created_at: new Date().toISOString(),
      reply_to_message: currentReplyObj,
      sender: {
        username: profile?.username || user.user_metadata?.username || 'You',
        avatar_url: profile?.avatar_url || user.user_metadata?.avatar_url || 'https://cdn.myanimelist.net/images/characters/9/310307.jpg',
        role: profile?.role,
        admin_title: profile?.admin_title,
        level: profile?.level
      }
    };

    setMessages(prev => {
      const next = [...prev, optimisticMsg];
      messagesCacheRef.current[currentConvId] = next;
      return next;
    });

    // 2. Optimistically update last message in conversation list & move to top
    const previewText = txt || (img ? 'Sent a photo' : gifUrl ? 'Sent a GIF' : 'Sent a voice message');
    setConversations(prev => {
      const match = prev.find(c => c.id === currentConvId);
      if (!match) return prev;
      const updated = { ...match, last_message_preview: previewText, updated_at: new Date().toISOString() };
      return [updated, ...prev.filter(c => c.id !== currentConvId)];
    });

    // Auto-scroll
    setTimeout(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }, 20);

    // 3. Asynchronously upload media and save to database
    try {
      setUploadingImage(true);
      let uploadedAudioUrl: string | null = null;
      if (audioBlob) {
        uploadedAudioUrl = await uploadAudio(audioBlob);
        optimisticMsg.audio_url = uploadedAudioUrl;
      }

      const mainInsertPayload: any = {
        conversation_id: currentConvId,
        sender_id: user.id,
        content: txt,
        image_url: img || null,
        audio_url: uploadedAudioUrl || null,
        gif_url: gifUrl || null,
        reply_to_id: replyingTo?.id && !String(replyingTo.id).startsWith('temp-') ? replyingTo.id : null,
        reply_to_message: currentReplyObj || null,
      };

      const res = await supabase
        .from('chat_messages')
        .insert(mainInsertPayload)
        .select(`*, sender:profiles(id, username, full_name, avatar_url, frame_id, level, show_level, title, role, admin_title)`)
        .maybeSingle();

      const insertedMsg = res.data;
      if (res.error) {
        console.error('Insert message error:', res.error.message);
        toast.error('Message failed to send');
        setMessages(prev => {
          const next = prev.filter(m => m.id !== tempId);
          messagesCacheRef.current[currentConvId] = next;
          return next;
        });
        return;
      }

      if (insertedMsg) {
        // Swap temp message with real record
        setMessages(prev => {
          const next = prev.map(m => m.id === tempId ? insertedMsg : m);
          messagesCacheRef.current[currentConvId] = next;
          return next;
        });

        if (chatChannel) {
          chatChannel.send({
            type: 'broadcast',
            event: 'new_message',
            payload: insertedMsg
          });
        }
      }

      // Update preview in database quietly
      if (previewText) {
        supabase.from('chat_conversations').update({ 
          last_message_preview: previewText,
          updated_at: new Date().toISOString()
        }).eq('id', currentConvId).then();
      }

      // Check for Alpha AI response
      const isAlphaChat = activeConv.type === 'direct' && activeConv.participants?.some((p: any) => p.user?.id === '5d38da6e-b568-4499-ab67-f588354add5d' || p.user?.username?.toLowerCase() === 'alpha');
      if (isAlphaChat && isLeaderOrStaff) {
        triggerAlphaResponse(currentConvId, txt);
      }
    } catch (err) {
      console.error('Send message error:', err);
    } finally {
      setUploadingImage(false);
      setShowGifTray(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await ImageAPI.uploadImage(file);
      setImageUrl(url);
    } catch (err) {
      toast.error('Failed to upload image');
    } finally {
      setUploadingImage(false);
    }
  };

  const cancelRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaRecorderRef.current.stream?.getTracks().forEach((track: any) => track.stop());
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    setAudioBlob(null);
  };

  const startRecording = async () => {
    if (typeof window === 'undefined') return;

    if (isRecording) {
      stopRecording();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const updateWaveform = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);

          const peaks: number[] = [];
          const step = Math.floor(dataArray.length / 16) || 1;
          for (let i = 0; i < 16; i++) {
            const val = dataArray[i * step] || 0;
            const height = Math.max(15, Math.min(100, Math.round((val / 255) * 100)));
            peaks.push(height);
          }
          setLiveWaveform(peaks);
          animFrameRef.current = requestAnimationFrame(updateWaveform);
        };
        updateWaveform();
      }

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      const chunks: BlobPart[] = [];

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
        setAudioBlob(blob);
        stream.getTracks().forEach(t => t.stop());
      };

      mediaRecorder.start(100);
      setIsRecording(true);
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds(s => s + 1);
      }, 1000);
    } catch (err: any) {
      toast.error('Microphone access denied or unavailable');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (audioContextRef.current) audioContextRef.current.close().catch(() => {});
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const deleteMessage = async (msgId: string) => {
    if (!supabase || !user || msgId.startsWith('temp-')) return;
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('chat_messages')
        .update({
          is_deleted: true,
          content: '',
          image_url: null,
          audio_url: null,
          gif_url: null,
          updated_at: nowIso,
        })
        .eq('id', msgId);
      if (error) throw error;
      setMessages(prev => {
        const next = prev.map(m =>
          m.id === msgId
            ? { ...m, is_deleted: true, content: '', image_url: undefined, audio_url: undefined, gif_url: undefined }
            : m
        );
        if (activeConvRef.current?.id) messagesCacheRef.current[activeConvRef.current.id] = next;
        return next;
      });
      toast.success('Message unsent');
    } catch {
      toast.error('Failed to unsend message');
    }
  };

  // Copy message text
  const copyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied to clipboard');
    } catch {
      toast.error('Could not copy text');
    }
  };

  // Pin / Unpin conversation (persisted per user)
  const handleTogglePin = async () => {
    if (!activeConv || !user || !supabase) return;
    const nextVal = !activeConv.is_pinned;
    try {
      await supabase
        .from('chat_participants')
        .update({ is_pinned: nextVal })
        .eq('conversation_id', activeConv.id)
        .eq('user_id', user.id);

      setActiveConv((prev: any) => prev ? { ...prev, is_pinned: nextVal } : prev);
      setConversations(prev =>
        prev
          .map(c => c.id === activeConv.id ? { ...c, is_pinned: nextVal } : c)
          .sort((a: any, b: any) => {
            if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
            return new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime();
          })
      );
      toast.success(nextVal ? 'Conversation pinned' : 'Conversation unpinned');
      setShowOptions(false);
    } catch {
      toast.error('Failed to update pin state');
    }
  };

  // Mute / Unmute conversation (persisted per user)
  const handleToggleMute = async () => {
    if (!activeConv || !user || !supabase) return;
    const nextVal = !activeConv.is_muted;
    try {
      await supabase
        .from('chat_participants')
        .update({ is_muted: nextVal })
        .eq('conversation_id', activeConv.id)
        .eq('user_id', user.id);

      setActiveConv((prev: any) => prev ? { ...prev, is_muted: nextVal } : prev);
      setConversations(prev =>
        prev.map(c => c.id === activeConv.id ? { ...c, is_muted: nextVal } : c)
      );
      toast.success(nextVal ? 'Notifications muted' : 'Notifications unmuted');
      setShowOptions(false);
    } catch {
      toast.error('Failed to update mute state');
    }
  };

  // Clear chat FOR YOU ONLY (preserves the other participant's history!)
  const handleClearChat = async () => {
    if (!activeConv || !user || !supabase) return;
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('chat_participants')
        .update({ last_cleared_at: nowIso, last_read_at: nowIso })
        .eq('conversation_id', activeConv.id)
        .eq('user_id', user.id);
      if (error) throw error;
      setActiveConv((prev: any) => prev ? { ...prev, last_cleared_at: nowIso } : prev);
      setConversations(prev => prev.map(c => c.id === activeConv.id ? { ...c, last_cleared_at: nowIso, unread_count: 0 } : c));
      setMessages([]);
      messagesCacheRef.current[activeConv.id] = [];
      toast.success('Cleared from your inbox');
      setShowOptions(false);
    } catch {
      toast.error('Failed to clear chat');
    }
  };

  const handleViewProfile = () => {
    if (!activeConv) return;
    const otherUser = activeConv.participants?.find((p: any) => p.user?.id !== user?.id)?.user;
    if (otherUser) {
      router.push(`/profile/${otherUser.username}`);
    }
  };

  // User Search to Start New DM
  const handleSearchUsers = async (query: string) => {
    setSearchUserQuery(query);
    if (!query.trim() || !supabase) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const { data } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url, role, frame_id, level, show_level, title, admin_title')
        .or(`full_name.ilike.%${query}%,username.ilike.%${query}%`)
        .neq('id', user?.id || '')
        .limit(6);
      setSearchResults(data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setIsSearching(false);
    }
  };

  const startDirectChat = async (targetUser: any) => {
    if (!user || !supabase) return;
    try {
      // Atomic server-side lookup-or-create (prevents duplicate DM threads!)
      const { data: convId, error: rpcError } = await supabase
        .rpc('get_or_create_direct_conversation', { p_other_user_id: targetUser.id });

      if (rpcError || !convId) {
        throw rpcError || new Error('Could not open conversation');
      }

      const existingConv = conversations.find((c: any) => c.id === convId);
      if (existingConv) {
        setShowNewChatModal(false);
        handleSelectConv(existingConv);
        return;
      }

      const { data: convData } = await supabase
        .from('chat_conversations')
        .select(`
          id,
          type,
          clan_id,
          last_message_preview,
          updated_at,
          created_at,
          clan:clans(id, name, avatar_url, level),
          participants:chat_participants(
            last_read_at,
            user:profiles(id, username, full_name, avatar_url, last_seen_at, frame_id, level, show_level, title, role, admin_title)
          )
        `)
        .eq('id', convId)
        .maybeSingle();

      const newConv = convData || {
        id: convId,
        type: 'direct',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        participants: [
          { user: { id: user.id, username: profile?.username || user.user_metadata?.username, full_name: profile?.full_name, avatar_url: profile?.avatar_url || user.user_metadata?.avatar_url } },
          { user: targetUser }
        ]
      };

      setConversations(prev => [newConv, ...prev.filter(c => c.id !== convId)]);
      setShowNewChatModal(false);
      handleSelectConv(newConv);
    } catch (err: any) {
      toast.error(err.message || 'Failed to start chat');
    }
  };

  // Filtered Conversations for Instant Search + Inbox Tabs
  const filteredConversations = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return conversations.filter(c => {
      if (inboxFilter === 'unread' && !(c.unread_count > 0)) return false;
      if (inboxFilter === 'clans' && c.type !== 'clan') return false;
      if (!q) return true;
      if (c.type === 'clan') {
        return c.clan?.name?.toLowerCase().includes(q);
      }
      const other = c.participants?.find((p: any) => p.user?.id !== user?.id)?.user;
      const dName = getDisplayName(other, '').toLowerCase();
      return dName.includes(q) || other?.username?.toLowerCase().includes(q);
    });
  }, [conversations, searchFilter, inboxFilter, user?.id]);

  // Lock background page scroll when New Chat modal is open
  useEffect(() => {
    if (!showNewChatModal) return;
    const prevBody = document.body.style.overflow;
    const prevDoc = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevDoc;
    };
  }, [showNewChatModal]);

  const scrollMaskStyle: React.CSSProperties = {
    maskImage: 'linear-gradient(to bottom, transparent 0px, black 20px, black calc(100% - 24px), transparent 100%)',
    WebkitMaskImage: 'linear-gradient(to bottom, transparent 0px, black 20px, black calc(100% - 24px), transparent 100%)',
  };

  if (!user) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center rounded-[32px] bg-white/[0.025] p-8 text-center font-sans select-none">
        <KagemiIcon name="message" size={48} className="mb-4 text-[#f3e6cc]/85" />
        <h3 className="mb-2 text-[22px] font-semibold tracking-tight text-white">
          Messages
        </h3>
        <p className="mb-7 max-w-xs text-[14px] leading-relaxed text-white/50">
          Sign in to chat privately with friends, share anime, and stay connected with your clan.
        </p>
        <button
          type="button"
          onClick={() => setShowAuthModal(true)}
          className="h-11 rounded-full bg-white px-7 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
        >
          Sign In
        </button>
        <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} onAuthSuccess={() => setShowAuthModal(false)} />
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col gap-3 overflow-hidden font-sans md:flex-row md:gap-4">
      {/* ===================== LEFT RAIL: INBOX ===================== */}
      <aside
        className={cn(
          'flex h-full w-full shrink-0 flex-col overflow-hidden rounded-[30px] bg-white/[0.028] md:w-[332px] lg:w-[372px]',
          activeConv ? 'hidden md:flex' : 'flex'
        )}
      >
        {/* Pinned Inbox Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/social"
              aria-label="Back to OtakuVerse"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-white/75 transition-colors hover:bg-white/[0.11] hover:text-white"
            >
              <KagemiIcon name="chevron-left" size={18} />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-[20px] font-semibold leading-tight tracking-tight text-white">
                Messages
              </h1>
              <p className="truncate text-[12px] text-white/42">
                {getDisplayName(profile || { username: user.user_metadata?.username }, 'Inbox')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playGummyTap();
              setShowNewChatModal(true);
            }}
            aria-label="New message"
            title="New message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
          >
            <KagemiIcon name="plus" size={18} strokeWidth={2.5} />
          </button>
        </div>

        {/* Borderless Capsule Search + Inbox Filters */}
        <div className="shrink-0 space-y-2.5 px-4 pb-3">
          <div className="relative flex items-center">
            <span className="pointer-events-none absolute left-3.5 text-white/38">
              <KagemiIcon name="search" size={15} />
            </span>
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search conversations..."
              className="h-10 w-full rounded-full bg-white/[0.055] pl-10 pr-9 text-[13px] text-white placeholder-white/38 outline-none transition-colors focus:bg-white/[0.095]"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter('')}
                aria-label="Clear search"
                className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <KagemiIcon name="close" size={12} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: 'All' },
              { id: 'unread', label: 'Unread' },
              { id: 'clans', label: 'Clans' },
            ] as const).map((tab) => {
              const active = inboxFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInboxFilter(tab.id)}
                  className={cn(
                    'rounded-full px-3.5 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-white text-[#09090b] font-semibold'
                      : 'text-white/50 hover:bg-white/[0.07] hover:text-white'
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Feathered Scrollable Conversation List */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain px-2.5 pt-2 pb-4 custom-scrollbar"
          style={scrollMaskStyle}
        >
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-white/45">
              <Loader2 className="h-4 w-4 animate-spin text-[#5eead4]" />
              <span>Loading conversations...</span>
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
              <KagemiIcon name="message" size={30} className="text-white/25" />
              <p className="text-[13px] text-white/45">
                {searchFilter ? 'No conversations match your search.' : 'No messages yet.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  playGummyTap();
                  setShowNewChatModal(true);
                }}
                className="mt-1 h-9 rounded-full bg-white/[0.08] px-5 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/[0.14] cursor-pointer"
              >
                Start a chat
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              {filteredConversations.map(c => {
                const isSelected = activeConv?.id === c.id;
                let title = 'Direct Message';
                let avatar = 'https://cdn.myanimelist.net/images/characters/9/310307.jpg';
                let isUserOnline = false;
                let otherParticipant: any = null;
                let clanLevel: number | undefined = undefined;

                if (c.type === 'clan') {
                  title = c.clan?.name || 'Clan Group';
                  avatar = c.clan?.avatar_url || avatar;
                  clanLevel = c.clan?.level || 1;
                } else if (c.type === 'direct') {
                  otherParticipant = c.participants?.find((p: any) => p.user?.id !== user.id)?.user;
                  if (otherParticipant) {
                    title = getDisplayName(otherParticipant);
                    avatar = otherParticipant.avatar_url || 'https://cdn.myanimelist.net/images/characters/9/310307.jpg';
                    isUserOnline = (otherParticipant?.id === '5d38da6e-b568-4499-ab67-f588354add5d' || otherParticipant?.username?.toLowerCase() === 'alpha')
                      ? true
                      : Boolean(activeUsers[otherParticipant.id]);
                  }
                }

                let timeFormatted = '';
                const timeSource = c.updated_at || otherParticipant?.last_seen_at;
                if (timeSource) {
                  try {
                    timeFormatted = formatDistanceToNow(new Date(timeSource), { addSuffix: false })
                      .replace('about ', '')
                      .replace('less than a minute', 'now')
                      .replace(' minutes', 'm')
                      .replace(' minute', 'm')
                      .replace(' hours', 'h')
                      .replace(' hour', 'h')
                      .replace(' days', 'd')
                      .replace(' day', 'd');
                  } catch {
                    timeFormatted = '';
                  }
                }

                const subtitle = c.last_message_preview || (isUserOnline ? 'Active now' : 'Start a conversation');

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectConv(c)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-[22px] px-3 py-2.5 text-left transition-colors cursor-pointer',
                      isSelected ? 'bg-white/[0.095]' : 'hover:bg-white/[0.045]'
                    )}
                  >
                    <div className="relative shrink-0 overflow-visible">
                      {c.type === 'direct' ? (
                        <ProfileAvatar
                          profile={{ ...otherParticipant, avatar_url: avatar, is_online: isUserOnline }}
                          className="h-12 w-12 rounded-full"
                        />
                      ) : (
                        <ClanAvatar
                          clan={{ id: c.clan?.id, avatar_url: avatar, level: clanLevel }}
                          className="h-12 w-12"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'flex min-w-0 items-center gap-1.5 truncate text-[14px] leading-snug',
                            isSelected || c.unread_count > 0
                              ? 'font-semibold text-white'
                              : 'font-medium text-white/88'
                          )}
                        >
                          <span className="truncate">{title}</span>
                          {c.is_pinned && (
                            <KagemiIcon name="bookmark" size={11} active className="shrink-0 text-[#f3e6cc]/80" />
                          )}
                          {c.is_muted && (
                            <KagemiIcon name="volume-off" size={12} className="shrink-0 text-white/35" />
                          )}
                        </span>
                        {timeFormatted && (
                          <span className="shrink-0 text-[11px] font-medium text-white/36 tabular-nums">
                            {timeFormatted}
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={cn(
                            'truncate text-[12.5px] leading-snug',
                            c.unread_count > 0
                              ? 'font-semibold text-white/90'
                              : isUserOnline && !c.last_message_preview
                                ? 'text-[#5eead4]/85'
                                : 'text-white/44'
                          )}
                        >
                          {subtitle}
                        </p>
                        {c.unread_count > 0 && (
                          <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-white px-1.5 text-[10.5px] font-bold text-[#09090b]">
                            {c.unread_count > 99 ? '99+' : c.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* ===================== RIGHT PANE: ACTIVE THREAD ===================== */}
      <section
        className={cn(
          'flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-[30px] bg-white/[0.02]',
          activeConv ? 'flex' : 'hidden md:flex'
        )}
      >
        {activeConv ? (
          <>
            {/* Translucent Thread Header */}
            {(() => {
              const isClan = activeConv.type === 'clan';
              let headerTitle = isClan ? activeConv.clan?.name : 'Direct Message';
              let headerAvatar = isClan ? activeConv.clan?.avatar_url : '';
              let otherUser: any = null;

              if (!isClan) {
                otherUser = activeConv.participants?.find((p: any) => p.user?.id !== user.id)?.user;
                if (otherUser) {
                  headerTitle = getDisplayName(otherUser);
                  headerAvatar = otherUser.avatar_url || 'https://cdn.myanimelist.net/images/characters/9/310307.jpg';
                }
              }

              const isUserOnline = (otherUser?.id === '5d38da6e-b568-4499-ab67-f588354add5d' || otherUser?.username?.toLowerCase() === 'alpha')
                ? true
                : (otherUser?.id ? Boolean(activeUsers[otherUser.id]) : false);

              const otherTitle = !isClan && otherUser ? getUserTitle(otherUser) : undefined;

              return (
                <header className="relative z-20 flex h-[68px] shrink-0 items-center justify-between gap-3 bg-[#101014]/75 px-4 backdrop-blur-xl sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelectConv(null)}
                      aria-label="Back to inbox"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-white/75 transition-colors hover:bg-white/[0.11] hover:text-white md:hidden cursor-pointer"
                    >
                      <KagemiIcon name="chevron-left" size={18} />
                    </button>

                    <div
                      onClick={!isClan ? handleViewProfile : undefined}
                      className={cn(
                        'flex min-w-0 items-center gap-3',
                        !isClan && 'cursor-pointer transition-opacity hover:opacity-85'
                      )}
                    >
                      <div className="relative shrink-0 overflow-visible">
                        {isClan ? (
                          <ClanAvatar clan={{ ...activeConv.clan, avatar_url: headerAvatar }} className="h-10 w-10" />
                        ) : (
                          <ProfileAvatar
                            profile={{ ...otherUser, avatar_url: headerAvatar, is_online: isUserOnline }}
                            className="h-10 w-10 rounded-full"
                          />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="truncate text-[15px] font-semibold leading-tight text-white">
                            {headerTitle}
                          </h2>
                          {otherTitle && (
                            <span className="hidden shrink-0 sm:inline-flex">
                              <UserTitleBadge user={otherUser} />
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11.5px] text-white/44">
                          {isClan
                            ? 'Clan conversation'
                            : isUserOnline
                              ? 'Active now'
                              : otherUser?.last_seen_at
                                ? `Active ${formatDistanceToNow(new Date(otherUser.last_seen_at))} ago`
                                : 'Offline'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Header Actions */}
                  <div className="relative shrink-0" ref={optionsRef}>
                    <button
                      type="button"
                      onClick={() => setShowOptions(!showOptions)}
                      aria-label="Conversation options"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.05] text-white/70 transition-colors hover:bg-white/[0.11] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="sliders" size={16} />
                    </button>

                    <AnimatePresence>
                      {showOptions && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.96, y: -4 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96, y: -4 }}
                          transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                          className="absolute right-0 mt-2 w-[186px] rounded-[20px] bg-[#16161c]/95 p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.75)] backdrop-blur-2xl"
                        >
                          {!isClan && (
                            <button
                              type="button"
                              onClick={() => {
                                handleViewProfile();
                                setShowOptions(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-[13px] font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                            >
                              <KagemiIcon name="user" size={15} />
                              <span>View profile</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleTogglePin}
                            className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-[13px] font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                          >
                            <KagemiIcon name="bookmark" size={15} active={Boolean(activeConv.is_pinned)} />
                            <span>{activeConv.is_pinned ? 'Unpin chat' : 'Pin chat'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleToggleMute}
                            className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-[13px] font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                          >
                            <KagemiIcon name={activeConv.is_muted ? 'volume' : 'volume-off'} size={15} />
                            <span>{activeConv.is_muted ? 'Unmute' : 'Mute'}</span>
                          </button>
                          <div className="my-1 h-px bg-white/[0.06]" />
                          <button
                            type="button"
                            onClick={handleClearChat}
                            className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-left text-[13px] font-medium text-rose-400 transition-colors hover:bg-rose-500/12 cursor-pointer"
                          >
                            <KagemiIcon name="trash" size={15} />
                            <span>Clear for me</span>
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </header>
              );
            })()}

            {/* Feathered Message Stream */}
            <div
              ref={scrollRef}
              className="flex flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-4 py-6 select-text custom-scrollbar sm:px-6"
              style={scrollMaskStyle}
            >
              {/* Clean Editorial Intro Card */}
              {(() => {
                const isClan = activeConv.type === 'clan';
                if (isClan) return null;
                const otherUser = activeConv.participants?.find((p: any) => p.user?.id !== user.id)?.user;
                if (!otherUser) return null;
                const otherTitle = getUserTitle(otherUser);

                return (
                  <div className="flex flex-col items-center justify-center pt-4 pb-8 text-center select-none">
                    <div
                      onClick={handleViewProfile}
                      className="mb-3.5 cursor-pointer transition-transform duration-200 hover:scale-[1.03]"
                    >
                      <ProfileAvatar profile={otherUser} className="h-20 w-20 rounded-full" />
                    </div>
                    <h2 className="text-[19px] font-semibold tracking-tight text-white">
                      {getDisplayName(otherUser)}
                    </h2>
                    {otherTitle && (
                      <div className="mt-1">
                        <UserTitleBadge user={otherUser} />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleViewProfile}
                      className="mt-4 h-9 rounded-full bg-white/[0.08] px-5 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/[0.14] cursor-pointer"
                    >
                      View profile
                    </button>
                    <div className="mt-7 h-px w-16 bg-white/[0.07]" />
                  </div>
                );
              })()}

              {/* Messages */}
              {messages.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-white/40">
                  Say hello to start the conversation.
                </div>
              ) : (
                messages.map((msg, idx) => {
                  const isMe = msg.sender_id === user.id;
                  const prevMsg = messages[idx - 1];
                  const nextMsg = messages[idx + 1];
                  const isFirstInStack = !prevMsg || prevMsg.sender_id !== msg.sender_id;
                  const isLastInStack = !nextMsg || nextMsg.sender_id !== msg.sender_id;
                  const msgDate = new Date(msg.created_at);
                  const showDateDivider =
                    !prevMsg || !isSameDay(msgDate, new Date(prevMsg.created_at));
                  const dateLabel = isToday(msgDate)
                    ? 'Today'
                    : isYesterday(msgDate)
                      ? 'Yesterday'
                      : format(msgDate, 'MMM d, yyyy');

                  const persistedHearts = Array.isArray(msg.reactions?.['❤️'])
                    ? msg.reactions!['❤️']
                    : [];
                  const isLiked = persistedHearts.includes(user.id) || likedMessageIds.has(msg.id);
                  const heartCount = Math.max(persistedHearts.length, isLiked ? 1 : 0);
                  const replyData = (msg as any).reply_to_message;

                  const otherParticipantRead = !isMe
                    ? null
                    : activeConv.participants?.find((p: any) => p.user?.id !== user.id)?.last_read_at;
                  const isSeen = Boolean(
                    isMe &&
                    otherParticipantRead &&
                    new Date(otherParticipantRead).getTime() >= msgDate.getTime()
                  );

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="my-4 flex items-center justify-center select-none">
                          <span className="rounded-full bg-white/[0.05] px-3 py-1 text-[11px] font-medium text-white/45">
                            {dateLabel}
                          </span>
                        </div>
                      )}
                      <div
                        className={cn(
                          'group relative flex items-end gap-2.5',
                          isMe ? 'justify-end' : 'justify-start',
                          isLastInStack ? 'mb-3.5' : 'mb-0.5'
                        )}
                      >
                        {/* Incoming Avatar */}
                        {!isMe && (
                          <div className="mb-0.5 w-7 shrink-0">
                            {isLastInStack ? (
                              <ProfileAvatar profile={msg.sender} className="h-7 w-7 rounded-full cursor-pointer" />
                            ) : (
                              <div className="w-7" />
                            )}
                          </div>
                        )}

                        {/* Message Bubble Stack */}
                        <div
                          className={cn(
                            'relative flex max-w-[80%] flex-col sm:max-w-[66%]',
                            isMe ? 'items-end' : 'items-start'
                          )}
                        >
                          {/* Sender Display Name in Clan Threads */}
                          {!isMe && activeConv.type === 'clan' && isFirstInStack && msg.sender && (
                            <span className="mb-1 ml-1 text-[11px] font-medium text-white/45">
                              {getDisplayName(msg.sender)}
                            </span>
                          )}

                          {msg.is_deleted ? (
                            <div className="rounded-[20px] bg-white/[0.04] px-4 py-2 text-[13px] italic text-white/38">
                              Message unsent
                            </div>
                          ) : (
                            <>
                              {/* Reply Quote */}
                              {replyData && (
                                <div className="mb-1 max-w-full truncate rounded-[14px] bg-white/[0.06] px-3 py-1.5 text-[11.5px] text-white/60">
                                  <span className="font-semibold text-[#5eead4]">
                                    {getDisplayName({ username: replyData.username, full_name: replyData.full_name })}:{' '}
                                  </span>
                                  <span>{replyData.content}</span>
                                </div>
                              )}

                              {/* Image Attachment */}
                              {msg.image_url && (
                                <div className="my-1 max-w-xs overflow-hidden rounded-[22px] bg-black/40">
                                  <img src={msg.image_url} alt="" className="h-auto w-full object-cover" />
                                </div>
                              )}

                              {/* GIF Attachment */}
                              {msg.gif_url && (
                                <div className="my-1 max-w-[180px] overflow-hidden rounded-[22px] bg-black/40">
                                  <img src={msg.gif_url} alt="GIF" className="h-auto w-full object-cover" />
                                </div>
                              )}

                              {/* Voice Note */}
                              {msg.audio_url && (
                                <VoiceMessagePlayer audioUrl={msg.audio_url} isMe={isMe} />
                              )}

                              {/* Shared Post / Anime Card */}
                              {msg.content && msg.content.includes('[SHADOW_SHARE]') && msg.content.includes('[/SHADOW_SHARE]') && (() => {
                                try {
                                  const raw = msg.content.split('[SHADOW_SHARE]')[1].split('[/SHADOW_SHARE]')[0];
                                  const parsedData = JSON.parse(raw);
                                  return <SharedMediaCard data={parsedData} isMe={isMe} />;
                                } catch {
                                  return null;
                                }
                              })()}

                              {/* Text Bubble */}
                              {msg.content && (!msg.content.includes('[SHADOW_SHARE]') || !msg.content.includes('[/SHADOW_SHARE]')) && (
                                <div
                                  onDoubleClick={() => handleHeartReaction(msg.id)}
                                  className={cn(
                                    'relative select-text px-4 py-2.5 text-[14px] leading-relaxed transition-transform active:scale-[0.99]',
                                    isMe
                                      ? cn(
                                          'bg-white text-[#09090b] font-medium rounded-[22px]',
                                          isLastInStack && 'rounded-br-[6px]'
                                        )
                                      : cn(
                                          'bg-white/[0.08] text-white/95 rounded-[22px]',
                                          isLastInStack && 'rounded-bl-[6px]'
                                        )
                                  )}
                                >
                                  {msg.content}

                                  {heartCount > 0 && (
                                    <span className="absolute -right-1.5 -bottom-2.5 flex h-6 min-w-[24px] items-center justify-center gap-0.5 rounded-full bg-[#18181e] px-1.5 text-[10.5px] font-semibold text-rose-400 shadow-[0_4px_12px_rgba(0,0,0,0.5)]">
                                      <KagemiIcon name="heart" size={11} active />
                                      {heartCount > 1 && <span>{heartCount}</span>}
                                    </span>
                                  )}
                                </div>
                              )}
                            </>
                          )}

                          {/* Timestamp, Edited flag & Read Receipt on Last Bubble in Stack */}
                          {isLastInStack && !msg.is_deleted && (
                            <div
                              className={cn(
                                'mt-1 flex items-center gap-1 px-1 text-[10.5px] text-white/35 tabular-nums',
                                isMe ? 'justify-end' : 'justify-start'
                              )}
                            >
                              {msg.edited_at && <span>edited ·</span>}
                              <span>{format(msgDate, 'h:mm a')}</span>
                              {isMe && !String(msg.id).startsWith('temp-') && (
                                <KagemiIcon
                                  name={isSeen ? 'check-all' : 'check'}
                                  size={12}
                                  className={isSeen ? 'text-[#5eead4]' : 'text-white/38'}
                                />
                              )}
                            </div>
                          )}
                        </div>

                        {/* Subtle Hover Actions */}
                        {!msg.is_deleted && (
                          <div
                            className={cn(
                              'flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100',
                              isMe ? 'order-first' : 'order-last'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => handleHeartReaction(msg.id)}
                              aria-label="React with heart"
                              title="Heart"
                              className={cn(
                                'flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/[0.08] cursor-pointer',
                                isLiked ? 'text-rose-400' : 'text-white/45 hover:text-rose-400'
                              )}
                            >
                              <KagemiIcon name="heart" size={14} active={isLiked} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMessageId(null);
                                setReplyingTo(msg);
                                document.getElementById('chat-composer-input')?.focus();
                              }}
                              aria-label="Reply"
                              title="Reply"
                              className="flex h-7 w-7 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                            >
                              <CornerUpLeft size={14} />
                            </button>
                            {msg.content && !msg.content.includes('[SHADOW_SHARE]') && (
                              <button
                                type="button"
                                onClick={() => copyMessage(msg.content)}
                                aria-label="Copy text"
                                title="Copy"
                                className="flex h-7 w-7 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                              >
                                <Copy size={13} />
                              </button>
                            )}
                            {msg.sender_id === user.id && msg.content && !msg.content.includes('[SHADOW_SHARE]') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyingTo(null);
                                  setEditingMessageId(msg.id);
                                  setInputMsg(msg.content);
                                  document.getElementById('chat-composer-input')?.focus();
                                }}
                                aria-label="Edit message"
                                title="Edit"
                                className="flex h-7 w-7 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                              >
                                <Pencil size={13} />
                              </button>
                            )}
                            {(msg.sender_id === user.id || isLeaderOrStaff) && (
                              <button
                                type="button"
                                onClick={() => deleteMessage(msg.id)}
                                aria-label="Unsend message"
                                title="Unsend"
                                className="flex h-7 w-7 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-rose-500/12 hover:text-rose-400 cursor-pointer"
                              >
                                <KagemiIcon name="trash" size={13} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })
              )}

              {/* Subtle Typing Indicator */}
              {Object.keys(typingUsers).length > 0 && (
                <div className="mb-2 flex items-end gap-2">
                  <div className="ml-9 flex items-center gap-1 rounded-[20px] rounded-bl-[6px] bg-white/[0.08] px-4 py-3">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/55 [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/55 [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/55" />
                  </div>
                </div>
              )}
            </div>

            {/* ===================== CAPSULE COMPOSER ===================== */}
            <div className="shrink-0 px-3 pt-2 pb-3 sm:px-5 sm:pb-4">
              {/* Reply Quote Bar */}
              {replyingTo && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-[16px] bg-white/[0.055] px-3.5 py-2 text-[12.5px] text-white/65">
                  <span className="truncate">
                    Replying to{' '}
                    <span className="font-semibold text-white">
                      {getDisplayName(replyingTo.sender, 'Member')}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    aria-label="Cancel reply"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <KagemiIcon name="close" size={12} />
                  </button>
                </div>
              )}

              {/* Image Preview Chip */}
              {imageUrl && (
                <div className="group relative mb-2 h-16 w-16 overflow-hidden rounded-[16px] bg-black/50">
                  <img src={imageUrl} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    aria-label="Remove image"
                    className="absolute inset-0 flex items-center justify-center bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
                  >
                    <KagemiIcon name="close" size={16} />
                  </button>
                </div>
              )}

              {/* Editing Banner */}
              {editingMessageId && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-[16px] bg-white/[0.06] px-3.5 py-2 text-[12.5px] text-white/75">
                  <span className="flex items-center gap-2 truncate">
                    <Pencil size={13} className="shrink-0 text-[#5eead4]" />
                    <span>Editing message</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMessageId(null);
                      setInputMsg('');
                    }}
                    aria-label="Cancel edit"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <KagemiIcon name="close" size={12} />
                  </button>
                </div>
              )}

              {/* Voice Preview Chip (leak-free memoized URL) */}
              {audioBlob && audioPreviewUrl && (
                <div className="mb-2 flex items-center gap-2">
                  <VoiceMessagePlayer audioUrl={audioPreviewUrl} isMe />
                  <button
                    type="button"
                    onClick={() => setAudioBlob(null)}
                    aria-label="Discard recording"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/60 transition-colors hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                  >
                    <KagemiIcon name="close" size={14} />
                  </button>
                </div>
              )}

              {/* Frosted GIF Tray */}
              <AnimatePresence>
                {showGifTray && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
                    className="mb-2.5 space-y-2.5 overflow-hidden rounded-[24px] bg-[#14141a]/95 p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
                  >
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[13px] font-semibold text-white">GIFs</span>
                      <button
                        type="button"
                        onClick={() => setShowGifTray(false)}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                      >
                        <KagemiIcon name="close" size={13} />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={gifQuery}
                      onChange={e => {
                        setGifQuery(e.target.value);
                        fetchGifs(e.target.value);
                      }}
                      placeholder="Search anime GIFs..."
                      className="h-9 w-full rounded-full bg-white/[0.06] px-4 text-[12.5px] text-white placeholder-white/38 outline-none focus:bg-white/[0.1]"
                    />
                    <div className="grid max-h-44 grid-cols-4 gap-2 overflow-y-auto overscroll-contain custom-scrollbar">
                      {gifResults.map(g => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => handleSendMessage(undefined, g.url)}
                          className="aspect-square overflow-hidden rounded-[12px] bg-black/40 transition-transform hover:scale-[1.03] cursor-pointer"
                        >
                          <img src={g.preview} alt="GIF" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Recording Bar vs Standard Capsule */}
              {isRecording ? (
                <div className="flex h-12 items-center gap-3 rounded-full bg-rose-500/[0.14] px-4">
                  <span className="text-[12.5px] font-semibold text-rose-300 tabular-nums">
                    {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:{String(recordingSeconds % 60).padStart(2, '0')}
                  </span>
                  <div className="flex h-6 flex-1 items-center justify-center gap-1 overflow-hidden">
                    {liveWaveform.map((h, i) => (
                      <div key={i} className="w-1 rounded-full bg-rose-300/85" style={{ height: `${h}%` }} />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={cancelRecording}
                    aria-label="Cancel recording"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-rose-300 cursor-pointer"
                  >
                    <KagemiIcon name="trash" size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="h-8 rounded-full bg-white px-4 text-[12.5px] font-semibold text-[#09090b] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => handleSendMessage(e)}
                  className="flex min-h-[50px] items-center gap-2 rounded-full bg-white/[0.06] px-2.5 py-1.5 transition-colors focus-within:bg-white/[0.095]"
                >
                  <button
                    type="button"
                    onClick={() => document.getElementById('chat-image-file-input')?.click()}
                    aria-label="Attach image"
                    title="Attach image"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                  >
                    {uploadingImage ? (
                      <Loader2 size={17} className="animate-spin text-[#5eead4]" />
                    ) : (
                      <ImageIcon size={18} />
                    )}
                  </button>
                  <input
                    id="chat-image-file-input"
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                  />

                  <input
                    id="chat-composer-input"
                    type="text"
                    value={inputMsg}
                    onChange={(e) => setInputMsg(e.target.value)}
                    onKeyDown={(e) => {
                      if (handleMentionKeyDown(e)) return;
                    }}
                    placeholder="Message..."
                    className="flex-1 bg-transparent text-[14px] text-white placeholder-white/38 outline-none"
                  />

                  {inputMsg.trim().length > 0 || imageUrl || audioBlob ? (
                    <button
                      type="submit"
                      disabled={uploadingImage}
                      className="flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 disabled:opacity-50 cursor-pointer"
                    >
                      <KagemiIcon name="send" size={14} active />
                      <span>Send</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={startRecording}
                        aria-label="Voice note"
                        title="Voice note"
                        className="flex h-9 w-9 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                      >
                        <KagemiIcon name="mic" size={18} />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = !showGifTray;
                          setShowGifTray(next);
                          if (next && gifResults.length === 0) fetchGifs(gifQuery);
                        }}
                        aria-label="GIFs"
                        title="GIFs"
                        className="flex h-9 w-9 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                      >
                        <Smile size={18} />
                      </button>

                      <button
                        type="button"
                        onClick={sendHeartMessage}
                        aria-label="Send heart"
                        title="Send heart"
                        className="flex h-9 w-9 items-center justify-center rounded-full text-rose-400 transition-transform hover:scale-110 hover:bg-white/[0.08] active:scale-90 cursor-pointer"
                      >
                        <KagemiIcon name="heart" size={18} active />
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>
          </>
        ) : (
          /* Unboxed Empty Thread State */
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center select-none">
            <KagemiIcon name="message" size={52} className="mb-4 text-[#f3e6cc]/75" />
            <h3 className="mb-1.5 text-[22px] font-semibold tracking-tight text-white">
              Your Messages
            </h3>
            <p className="mb-6 max-w-xs text-[14px] leading-relaxed text-white/48">
              Choose a conversation or start a new private thread with someone on Kagemi.
            </p>
            <button
              type="button"
              onClick={() => {
                playGummyTap();
                setShowNewChatModal(true);
              }}
              className="h-10 rounded-full bg-white px-6 text-[13.5px] font-semibold text-[#09090b] transition-transform hover:bg-white/90 active:scale-95 cursor-pointer"
            >
              New message
            </button>
          </div>
        )}
      </section>

      {/* ===================== PORTALED NEW CHAT MODAL ===================== */}
      {typeof window !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showNewChatModal && (
              <div className="fixed inset-0 z-[100010] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl font-sans overscroll-contain">
                <div className="absolute inset-0" onClick={() => setShowNewChatModal(false)} />
                <motion.div
                  initial={{ scale: 0.96, opacity: 0, y: 10 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.96, opacity: 0, y: 10 }}
                  transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                  className="relative z-10 w-full max-w-sm space-y-4 rounded-[30px] bg-[#101015]/95 p-6 shadow-[0_28px_80px_rgba(0,0,0,0.8)] backdrop-blur-2xl"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <KagemiIcon name="message" size={22} active className="text-[#f3e6cc]" />
                      <h3 className="text-[18px] font-semibold tracking-tight text-white">
                        New message
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowNewChatModal(false)}
                      aria-label="Close"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-white/60 transition-colors hover:bg-white/[0.14] hover:text-white cursor-pointer"
                    >
                      <KagemiIcon name="close" size={14} />
                    </button>
                  </div>

                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-4 text-white/38">
                      <KagemiIcon name="search" size={15} />
                    </span>
                    <input
                      type="text"
                      value={searchUserQuery}
                      onChange={e => handleSearchUsers(e.target.value)}
                      placeholder="Search by name or @username..."
                      autoFocus
                      className="h-11 w-full rounded-full bg-white/[0.06] pl-11 pr-4 text-[13.5px] text-white placeholder-white/38 outline-none focus:bg-white/[0.1]"
                    />
                  </div>

                  <div className="max-h-64 space-y-1 overflow-y-auto overscroll-contain custom-scrollbar">
                    {isSearching ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-white/45">
                        <Loader2 className="h-4 w-4 animate-spin text-[#5eead4]" />
                        <span>Searching...</span>
                      </div>
                    ) : searchResults.length === 0 ? (
                      <div className="py-8 text-center text-[13px] text-white/42">
                        {searchUserQuery ? 'No members found.' : 'Type a name to start chatting.'}
                      </div>
                    ) : (
                      searchResults.map(u => {
                        const t = getUserTitle(u);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => startDirectChat(u)}
                            className="flex w-full items-center justify-between gap-3 rounded-[20px] p-2.5 text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <ProfileAvatar profile={u} className="h-10 w-10 shrink-0 rounded-full" />
                              <div className="min-w-0">
                                <p className="truncate text-[13.5px] font-semibold text-white">
                                  {getDisplayName(u)}
                                </p>
                                {t && (
                                  <div className="mt-0.5">
                                    <UserTitleBadge user={u} />
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-full bg-white/[0.08] px-3 py-1 text-[11.5px] font-semibold text-[#f3e6cc]">
                              Chat
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
