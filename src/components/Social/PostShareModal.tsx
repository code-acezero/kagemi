"use client";

import React, { useState, useEffect } from 'react';
import { Copy, Share2, Send, Search, Check, Globe, MessageSquare, Play, X, User } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { toast } from '@/lib/toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Drawer, DrawerContent, DrawerTrigger } from '@/components/ui/drawer';
import { useIsMobile } from '@/hooks/useIsMobile';
import { cn } from '@/lib/utils';

export interface MediaShareData {
  id: string;
  title: string;
  poster?: string;
  synopsis?: string;
  type?: string;
  rating?: string;
  totalEpisodes?: number;
  episodeNumber?: number;
  url: string;
}

interface PostShareModalProps {
  post?: {
    id: string;
    content?: string;
    image_url?: string;
    profiles?: {
      username?: string;
      avatar_url?: string;
    };
  } | null;
  mediaData?: MediaShareData | null;
  customUrl?: string;
  customTitle?: string;
  customContent?: string;
  customImage?: string;
  trigger?: React.ReactNode;
  isOpen?: boolean;
  onClose?: () => void;
}

export default function PostShareModal({
  post,
  mediaData,
  customUrl,
  customTitle,
  customContent,
  customImage,
  trigger,
  isOpen,
  onClose
}: PostShareModalProps) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [recentUsers, setRecentUsers] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [sendingToId, setSendingToId] = useState<string | null>(null);
  const [sentMap, setSentMap] = useState<Record<string, boolean>>({});
  const [internalOpen, setInternalOpen] = useState(false);

  const open = isOpen !== undefined ? isOpen : internalOpen;
  const setOpen = (val: boolean) => {
    setInternalOpen(val);
    if (!val && onClose) onClose();
  };

  const shareUrl = customUrl 
    ? customUrl 
    : (mediaData?.url 
      ? (mediaData.url.startsWith('http') ? mediaData.url : (typeof window !== 'undefined' ? `${window.location.origin}${mediaData.url}` : mediaData.url))
      : (typeof window !== 'undefined' && post ? `${window.location.origin}/social?post=${post.id}` : (typeof window !== 'undefined' ? window.location.href : '')));

  const shareTitle = customTitle || mediaData?.title || (post ? `Post by ${post.profiles?.username || 'Shadow Agent'}` : 'Kagemi');
  const shareText = customContent || mediaData?.synopsis || post?.content || 'Check this out on Kagemi!';
  const sharePoster = customImage || mediaData?.poster || post?.image_url || post?.profiles?.avatar_url;

  // Auto-load recent chat partners when opening, or search username suggestions when typing
  useEffect(() => {
    if (!open || !supabase || !user) return;

    let isMounted = true;

    const loadUsers = async () => {
      setLoadingUsers(true);
      try {
        const queryTerm = searchQuery.trim().replace(/^@/, '');

        if (!queryTerm) {
          // 1. Auto-load recent chat partners from chat_participants
          const { data: myParts } = await supabase
            .from('chat_participants')
            .select('conversation_id')
            .eq('user_id', user.id);

          if (myParts && myParts.length > 0) {
            const convIds = myParts.map((p: any) => p.conversation_id);
            const { data: recentParts } = await supabase
              .from('chat_participants')
              .select('user_id, profile:profiles(id, username, avatar_url, frame_id, level)')
              .in('conversation_id', convIds)
              .neq('user_id', user.id)
              .limit(12);

            if (recentParts && recentParts.length > 0 && isMounted) {
              const fetchedProfiles = recentParts.map((rp: any) => rp.profile).filter(Boolean);
              // Deduplicate by profile id
              const unique = Array.from(new Map(fetchedProfiles.map((p: any) => [p.id, p])).values());
              setUsers(unique);
              setRecentUsers(unique);
            } else if (isMounted) {
              // Fallback to top profiles if no recent chats exist
              const { data: fallbackProfiles } = await supabase
                .from('profiles')
                .select('id, username, avatar_url, frame_id, level')
                .neq('id', user.id)
                .limit(8);
              setUsers(fallbackProfiles || []);
            }
          } else if (isMounted) {
            const { data: fallbackProfiles } = await supabase
              .from('profiles')
              .select('id, username, avatar_url, frame_id, level')
              .neq('id', user.id)
              .limit(8);
            setUsers(fallbackProfiles || []);
          }
        } else {
          // 2. Live username search suggestions (same as mention suggestions)
          const { data: searchResults } = await supabase
            .from('profiles')
            .select('id, username, avatar_url, frame_id, level')
            .neq('id', user.id)
            .ilike('username', `%${queryTerm}%`)
            .limit(10);

          if (isMounted) {
            setUsers(searchResults || []);
          }
        }
      } catch (err) {
        console.error('Error fetching share users:', err);
      } finally {
        if (isMounted) setLoadingUsers(false);
      }
    };

    const timer = setTimeout(loadUsers, 150);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [open, searchQuery, user]);

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
      } catch (err) {}
    } else {
      handleCopyLink();
    }
  };

  const handleSendPrivateMessage = async (recipientId: string) => {
    if (!user || !supabase) {
      toast.error("Please log in to send private messages");
      return;
    }
    setSendingToId(recipientId);

    try {
      // 1. Check for existing direct conversation
      const { data: myParts } = await supabase
        .from('chat_participants')
        .select('conversation_id, conversation:chat_conversations(id, type)')
        .eq('user_id', user.id);

      let convId: string | null = null;
      if (myParts && myParts.length > 0) {
        const directIds = myParts
          .filter((p: any) => p.conversation?.type === 'direct')
          .map((p: any) => p.conversation_id);

        if (directIds.length > 0) {
          const { data: targetParts } = await supabase
            .from('chat_participants')
            .select('conversation_id')
            .in('conversation_id', directIds)
            .eq('user_id', recipientId)
            .limit(1);

          if (targetParts && targetParts.length > 0) {
            convId = targetParts[0].conversation_id;
          }
        }
      }

      // 2. Create direct conversation if missing
      if (!convId) {
        const { data: newConv, error: convErr } = await supabase
          .from('chat_conversations')
          .insert({ type: 'direct' })
          .select()
          .single();

        if (convErr) throw convErr;
        convId = newConv.id;

        await supabase.from('chat_participants').insert([
          { conversation_id: convId, user_id: user.id },
          { conversation_id: convId, user_id: recipientId }
        ]);
      }

      // 3. Construct structured share payload or link
      const sharePayload: MediaShareData = mediaData ? {
        ...mediaData,
        url: shareUrl
      } : {
        id: post?.id || 'post',
        title: shareTitle,
        poster: sharePoster,
        synopsis: shareText,
        type: 'Post',
        url: shareUrl
      };

      const messageContent = `[SHADOW_SHARE]${JSON.stringify(sharePayload)}[/SHADOW_SHARE]`;

      // 4. Send message in chat_messages
      const { error: msgErr } = await supabase
        .from('chat_messages')
        .insert({
          conversation_id: convId,
          sender_id: user.id,
          content: messageContent,
        });

      if (msgErr) throw msgErr;

      // 5. Update conversation status
      await supabase.from('chat_conversations').update({
        updated_at: new Date().toISOString(),
        last_message_preview: `Shared ${shareTitle}`
      }).eq('id', convId);

      setSentMap(prev => ({ ...prev, [recipientId]: true }));
      toast.success("Shared in chat inbox!");
    } catch (err: any) {
      console.error("Failed to send DM:", err);
      toast.error(err.message || "Failed to send private message");
    } finally {
      setSendingToId(null);
    }
  };

  const content = (
    <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1 custom-scrollbar w-full">
      {/* Sleek Preview Card */}
      <div className="p-3.5 rounded-[22px] bg-white/[0.045] flex items-center gap-3.5">
        {sharePoster ? (
          <div className="w-12 h-16 rounded-[12px] overflow-hidden relative shrink-0">
            <img src={sharePoster} alt="" className="w-full h-full object-cover" />
          </div>
        ) : (
          <div className="w-11 h-11 rounded-full bg-[#f3e6cc]/14 flex items-center justify-center text-[#f3e6cc] shrink-0">
            <Share2 size={18} />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-[14px] font-semibold text-white truncate">{shareTitle}</span>
            {mediaData?.type && (
              <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-medium bg-[#f3e6cc]/14 text-[#f3e6cc] shrink-0">
                {mediaData.type}
              </span>
            )}
          </div>
          <p className="text-[12.5px] text-white/50 line-clamp-2 leading-snug">{shareText}</p>
        </div>
      </div>

      {/* Quick Action Buttons */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          onClick={handleNativeShare}
          className="h-10 px-4 rounded-full bg-[#f3e6cc] text-[#161412] hover:bg-[#faf2e1] transition-all text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Share2 size={14} /> Share
        </button>
        <button
          onClick={handleCopyLink}
          className="h-10 px-4 rounded-full bg-white/[0.07] text-white hover:bg-white/[0.13] transition-all text-[13px] font-medium flex items-center justify-center gap-2 cursor-pointer"
        >
          {copied ? <Check size={14} className="text-[#2dd4bf]" /> : <Copy size={14} />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>

      {/* Send via Direct Message */}
      <div className="space-y-2.5 pt-2">
        <div className="flex items-center justify-between">
          <span className="text-[12.5px] font-semibold text-white/80 flex items-center gap-1.5">
            <MessageSquare size={14} className="text-[#f3e6cc]" /> Send in Chat
          </span>
          <span className="text-[11.5px] text-white/40">
            {!searchQuery ? 'Recent' : 'Results'}
          </span>
        </div>

        {/* Search Username Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search @username..."
            className="h-11 w-full bg-white/[0.055] rounded-full pl-10 pr-9 text-[13px] text-white placeholder-white/38 focus:outline-none focus:bg-white/[0.09] transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-white p-0.5 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* User Suggestions List */}
        <div className="max-h-48 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
          {loadingUsers ? (
            <div className="text-center py-5 text-[12.5px] text-white/45 flex items-center justify-center gap-2">
              <div className="w-3.5 h-3.5 border-2 border-[#f3e6cc] border-t-transparent rounded-full animate-spin" />
              Loading...
            </div>
          ) : users.length === 0 ? (
            <div className="text-center py-5 text-[12.5px] text-white/40">
              {searchQuery ? 'No matching users' : 'No recent chats'}
            </div>
          ) : (
            users.map((u) => {
              const isSent = sentMap[u.id];
              const isSending = sendingToId === u.id;

              return (
                <div
                  key={u.id}
                  className="flex items-center justify-between px-2.5 py-2 rounded-[18px] hover:bg-white/[0.06] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ProfileAvatar profile={u} className="w-9 h-9 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[13.5px] font-medium text-white block truncate">
                        @{u.username}
                      </span>
                      {u.level !== undefined && (
                        <span className="text-[11px] text-white/40">Level {u.level}</span>
                      )}
                    </div>
                  </div>

                  <button
                    disabled={isSent || isSending}
                    onClick={() => handleSendPrivateMessage(u.id)}
                    className={cn(
                      'px-3.5 h-8 rounded-full text-[12px] font-semibold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer',
                      isSent
                        ? 'bg-[#2dd4bf]/15 text-[#5eead4]'
                        : 'bg-[#f3e6cc] hover:bg-[#faf2e1] text-[#161412] active:scale-95'
                    )}
                  >
                    {isSending ? (
                      <div className="w-3 h-3 border-2 border-[#161412] border-t-transparent rounded-full animate-spin" />
                    ) : isSent ? (
                      <>
                        <Check size={12} /> Sent
                      </>
                    ) : (
                      <>
                        <Send size={11} /> Send
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  if (trigger) {
    if (isMobile) {
      return (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerTrigger asChild>{trigger}</DrawerTrigger>
          <DrawerContent className="bg-[#0d0d10]/95 backdrop-blur-2xl border-0 text-white p-5 max-h-[85vh] rounded-t-[32px]">
            <div className="flex items-center justify-between pb-3 mb-1">
              <span className="text-[16px] font-semibold text-white flex items-center gap-2">
                <Share2 size={16} className="text-[#f3e6cc]" /> Share
              </span>
            </div>
            {content}
          </DrawerContent>
        </Drawer>
      );
    }

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent className="w-96 bg-[#0d0d10]/95 backdrop-blur-2xl border-0 text-white p-5 rounded-[32px] shadow-[0_28px_72px_rgba(0,0,0,0.75)] z-50">
          <div className="flex items-center justify-between pb-3 mb-1">
            <span className="text-[16px] font-semibold text-white flex items-center gap-2">
              <Share2 size={16} className="text-[#f3e6cc]" /> Share
            </span>
          </div>
          {content}
        </PopoverContent>
      </Popover>
    );
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-[#0d0d10]/95 backdrop-blur-2xl border-0 text-white p-5 rounded-[32px] shadow-[0_32px_90px_rgba(0,0,0,0.8)] flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between pb-3 mb-1 shrink-0">
          <span className="text-[16px] font-semibold text-white flex items-center gap-2">
            <Share2 size={16} className="text-[#f3e6cc]" /> Share
          </span>
          <button
            onClick={() => setOpen(false)}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
        {content}
      </div>
    </div>
  );
}
