"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Heart,
  MessageCircle,
  Send,
  Bookmark,
  MoreHorizontal,
  BarChart2,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Share2,
  Trash2,
  Flag,
  Repeat2,
  Play,
  Star,
  EyeOff,
  Eye,
  Smile,
  Image as ImageIcon,
} from 'lucide-react';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { formatDistanceToNow } from 'date-fns';
import { UserTitleBadge } from '@/components/ui/UserTitleBadge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Link2, Pin, Copy, BellOff, UserX } from 'lucide-react';
import {
  hidePostForUser,
  unhidePostForUser,
  muteAuthorForDays,
  recordAuthorInteraction,
} from '@/lib/socialAlgorithm';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from '@/lib/toast';
import { RenderMentions } from '@/lib/mentions';
import PostShareModal from '@/components/Social/PostShareModal';
import { playGummyPop } from '@/lib/audioManager';
import { atraxSquishTapVariants, atraxChipTapVariants } from '@/lib/atraxMotion';
import ChibiAnimeIcon from '@/components/Social/ChibiAnimeIcon';
import { cn } from '@/lib/utils';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { getDisplayName, getUsernameHandle } from '@/lib/identity';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import { supabase } from '@/lib/supabase';
import { CornerDownRight, Loader2, X } from 'lucide-react';

export interface PollOption {
  id: number;
  text: string;
  votes: string[];
}

export interface PollData {
  type: 'poll' | 'quiz';
  question: string;
  options: PollOption[];
  correctOptionIndex?: number;
}

export interface AttachedMedia {
  id: string | number;
  title: string;
  image: string;
  type?: string;
  score?: string | number;
  episodes?: number;
}

export interface NholmPostCardProps {
  post: any;
  highlightId?: string;
  onLike: () => void;
  onComment: () => void;
  onQuickComment?: (content: string) => Promise<void>;
  onShare?: (platform?: string) => void;
  onBookmark?: () => void;
  onDelete?: () => void;
  onImageClick?: (src: string) => void;
  currentUserId?: string;
  onVotePoll?: (postId: string, optionIndex: number) => void;
}

const ANIME_REACTIONS = [
  { id: 'heart', emoji: '❤️', label: 'Love' },
  { id: 'fire', emoji: '🔥', label: 'Hype' },
  { id: 'cry', emoji: '😭', label: 'Feels' },
  { id: 'laugh', emoji: '😂', label: 'Lmao' },
  { id: 'mindblown', emoji: '🤯', label: 'Peak' },
  { id: 'crown', emoji: '👑', label: 'GOAT' },
];

export default function NholmPostCard({
  post,
  highlightId,
  onLike,
  onComment,
  onQuickComment,
  onBookmark,
  onDelete,
  onImageClick,
  currentUserId,
  onVotePoll,
}: NholmPostCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(Boolean(post.is_bookmarked));
  const [showHeartAnim, setShowHeartAnim] = useState(false);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [imgFallbacks, setImgFallbacks] = useState<Record<number, string>>({});

  useEffect(() => {
    setIsBookmarked(Boolean(post.is_bookmarked));
  }, [post.is_bookmarked]);

  const resolvePostImg = (idx: number) => {
    if (imgFallbacks[idx]) return imgFallbacks[idx];
    const raw = post.images?.[idx];
    return raw ? getOptimizedImageUrl(raw) : '';
  };

  const handlePostImgError = (idx: number) => {
    const raw = post.images?.[idx];
    if (!raw) {
      setFailedImages((prev) => ({ ...prev, [idx]: true }));
      return;
    }
    const current = imgFallbacks[idx] || getOptimizedImageUrl(raw);
    if (!current.includes('images.weserv.nl')) {
      setImgFallbacks((prev) => ({
        ...prev,
        [idx]: `https://images.weserv.nl/?url=${encodeURIComponent(raw)}`,
      }));
    } else if (current !== raw) {
      setImgFallbacks((prev) => ({ ...prev, [idx]: raw }));
    } else {
      setFailedImages((prev) => ({ ...prev, [idx]: true }));
    }
  };

  const [showReactionTray, setShowReactionTray] = useState(false);
  const [activeReaction, setActiveReaction] = useState<string | null>(null);
  const [repostCount, setRepostCount] = useState(0);
  const [hasReposted, setHasReposted] = useState(false);

  const [quickReply, setQuickReply] = useState('');
  const [isSendingQuickReply, setIsSendingQuickReply] = useState(false);

  // Overflow menu client-side states (Hide / Mute / Notifications / Pin)
  const [isHidden, setIsHidden] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isMutedNotifs, setIsMutedNotifs] = useState(false);

  // Facebook-style inline expanding comments state
  const [isCommentsExpanded, setIsCommentsExpanded] = useState(false);
  const [inlineComments, setInlineComments] = useState<any[]>([]);
  const [isLoadingInline, setIsLoadingInline] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);
  const [likedCommentIds, setLikedCommentIds] = useState<Record<string, boolean>>({});
  const replyInputRef = React.useRef<HTMLInputElement>(null);

  const buildCommentTree = (rows: any[]) => {
    const map = new Map<string, any>();
    const roots: any[] = [];
    rows.forEach((r) => {
      map.set(r.id, { ...r, replies: [] });
    });
    map.forEach((node) => {
      if (node.parent_id && map.has(node.parent_id)) {
        map.get(node.parent_id).replies.push(node);
      } else {
        roots.push(node);
      }
    });
    return roots;
  };

  const fetchInlineComments = async () => {
    if (!supabase || !post.id) return;
    setIsLoadingInline(true);
    try {
      let { data, error } = await supabase
        .from('social_comments')
        .select('*, user:profiles!social_comments_user_id_fkey_profiles(id, username, full_name, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)')
        .eq('post_id', post.id)
        .order('created_at', { ascending: true });

      if (error) {
        const retry = await supabase
          .from('social_comments')
          .select('*, user:profiles!social_comments_user_id_fkey_profiles(username, avatar_url, role, level, admin_title, title, frame_id, show_level, settings, updated_at)')
          .eq('post_id', post.id)
          .order('created_at', { ascending: true });
        data = retry.data;
      }
      setInlineComments(buildCommentTree(data || []));
    } catch {
      // ignore
    } finally {
      setIsLoadingInline(false);
    }
  };

  const handleToggleExpandComments = async () => {
    playGummyPop(0.25);
    const next = !isCommentsExpanded;
    setIsCommentsExpanded(next);
    if (next && inlineComments.length === 0) {
      await fetchInlineComments();
    }
  };

  const [localPoll, setLocalPoll] = useState<PollData | null>(() => {
    if (post.poll_data) return post.poll_data;
    if (post.content && post.content.includes('<!--POLL_DATA:')) {
      try {
        const match = post.content.match(/<!--POLL_DATA:(.*?)-->/);
        if (match && match[1]) return JSON.parse(match[1]);
      } catch {}
    }
    return null;
  });

  const [attachedMedia] = useState<AttachedMedia | null>(() => {
    if (post.content && post.content.includes('<!--MEDIA_ATTACH:')) {
      try {
        const match = post.content.match(/<!--MEDIA_ATTACH:(.*?)-->/);
        if (match && match[1]) return JSON.parse(match[1]);
      } catch {}
    }
    return null;
  });

  const isSpoiler =
    (post.content &&
      (post.content.includes('<!--SPOILER:true-->') ||
        post.content.toLowerCase().includes('#spoiler'))) ||
    false;
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);

  let cleanContent = post.content
    ? post.content
        .replace(/<!--POLL_DATA:.*?-->/g, '')
        .replace(/<!--MEDIA_ATTACH:.*?-->/g, '')
        .replace(/<!--SPOILER:.*?-->/g, '')
        .trim()
    : '';

  const [postMeta] = useState<{ header?: string; captionPos?: 'above' | 'below' } | null>(() => {
    if (post.content && post.content.includes('<!--POST_META:')) {
      try {
        const match = post.content.match(/<!--POST_META:(.*?)-->/);
        if (match && match[1]) return JSON.parse(match[1]);
      } catch {}
    }
    return null;
  });

  if (cleanContent.includes('<!--POST_META:')) {
    cleanContent = cleanContent.replace(/<!--POST_META:.*?-->/g, '').trim();
  }

  const handleDoubleTap = () => {
    setShowHeartAnim(true);
    playGummyPop(0.35);
    if (!post.is_liked_by_user) onLike();
    setTimeout(() => setShowHeartAnim(false), 800);
  };

  const handleVote = (optionIdx: number) => {
    if (!currentUserId || !localPoll) return;
    playGummyPop(0.3);
    const hasVoted = localPoll.options.some((opt) => opt.votes?.includes(currentUserId));
    if (hasVoted) return;

    const updatedOptions = localPoll.options.map((opt, idx) =>
      idx === optionIdx ? { ...opt, votes: [...(opt.votes || []), currentUserId] } : opt
    );
    setLocalPoll({ ...localPoll, options: updatedOptions });
    if (onVotePoll) onVotePoll(post.id, optionIdx);
    toast.success(localPoll.type === 'quiz' ? 'Answer submitted!' : 'Vote recorded!');
  };

  const handleSelectReaction = (reaction: (typeof ANIME_REACTIONS)[0]) => {
    playGummyPop(0.35);
    if (activeReaction === reaction.id) {
      setActiveReaction(null);
      if (post.is_liked_by_user) onLike();
    } else {
      setActiveReaction(reaction.id);
      if (!post.is_liked_by_user) onLike();
      toast.success(`Reacted with ${reaction.emoji} ${reaction.label}`);
    }
    setShowReactionTray(false);
  };

  const handleRepost = () => {
    playGummyPop(0.3);
    setHasReposted(!hasReposted);
    setRepostCount((prev) => (hasReposted ? prev - 1 : prev + 1));
    toast.success(hasReposted ? 'Repost removed' : 'Reposted to your profile!');
  };

  const handleSendQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickReply.trim()) return;
    if (!currentUserId) {
      toast.error('Please sign in to reply');
      return;
    }

    const text = quickReply.trim();
    setIsSendingQuickReply(true);
    playGummyPop(0.35);
    try {
      if (replyTarget && supabase) {
        const { error } = await supabase.from('social_comments').insert({
          post_id: post.id,
          user_id: currentUserId,
          parent_id: replyTarget.id,
          content: text,
        });
        if (error) throw error;
        setReplyTarget(null);
        setIsCommentsExpanded(true);
        await fetchInlineComments();
      } else if (onQuickComment) {
        await onQuickComment(text);
        if (isCommentsExpanded) {
          await fetchInlineComments();
        }
      } else if (supabase) {
        const { error } = await supabase.from('social_comments').insert({
          post_id: post.id,
          user_id: currentUserId,
          parent_id: null,
          content: text,
        });
        if (error) throw error;
        setIsCommentsExpanded(true);
        await fetchInlineComments();
      } else {
        onComment();
      }
      setQuickReply('');
      toast.success('Comment posted!');
    } catch (err) {
      console.error(err);
      toast.error('Could not send comment');
    } finally {
      setIsSendingQuickReply(false);
    }
  };

  const totalVotes = localPoll
    ? localPoll.options.reduce((acc, opt) => acc + (opt.votes?.length || 0), 0)
    : 0;
  const userVotedIdx =
    localPoll && currentUserId
      ? localPoll.options.findIndex((opt) => opt.votes?.includes(currentUserId))
      : -1;
  const hasUserVoted = userVotedIdx !== -1;

  const likesCount = post.likes_count || 0;
  const commentsCount = post.comments_count || 0;
  const author = post.user || post.profiles;
  const authorDisplayName = getDisplayName(author, 'Otaku Explorer');
  const authorHandle = getUsernameHandle(author);
  const isOwner = Boolean(currentUserId && currentUserId === post.user_id);

  if (isHidden) {
    return (
      <div className="flex w-full items-center justify-between rounded-[24px] bg-white/[0.025] px-5 py-3.5 text-[13px] text-white/50">
        <span>Post hidden from your feed.</span>
        <button
          type="button"
          onClick={() => {
            unhidePostForUser(post.id);
            setIsHidden(false);
          }}
          className="rounded-full bg-white/[0.07] px-3.5 py-1 text-[12px] font-medium text-[#f3e6cc] transition-colors hover:bg-white/[0.13] cursor-pointer"
        >
          Undo
        </button>
      </div>
    );
  }

  return (
    <article
      id={`post-${post.id}`}
      style={{ contain: 'layout style' }}
      className={cn(
        'w-full overflow-hidden rounded-[28px] bg-[#101014] transition-colors duration-150 hover:bg-[#141419]',
        highlightId === post.id && 'ring-1 ring-[#f3e6cc]/45'
      )}
    >
      {/* Seamless Header */}
      <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <ProfileAvatar profile={author} className="h-10 w-10 shrink-0 cursor-pointer" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    window.location.href = `/profile/${author?.username}`;
                  }}
                  className="truncate text-[14.5px] font-semibold leading-snug text-white hover:underline cursor-pointer"
                >
                  {authorDisplayName}
                </span>
                <UserTitleBadge user={author} variant="pill" className="shrink-0" />
              </div>
              <p className="truncate text-[12px] text-white/42">
                {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
              </p>
          </div>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="More post options"
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/50 outline-none transition-colors hover:bg-white/[0.08] hover:text-white data-[state=open]:bg-white/[0.1] data-[state=open]:text-white cursor-pointer"
          >
            <MoreHorizontal size={18} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="min-w-[186px] rounded-[20px] border-0 bg-[#141418]/96 p-1.5 text-white shadow-[0_18px_48px_rgba(0,0,0,0.72)] backdrop-blur-2xl"
          >
            {/* Group 1: Save & Share */}
            <DropdownMenuItem
              onClick={() => {
                playGummyPop(0.28);
                setIsBookmarked(!isBookmarked);
                if (onBookmark) onBookmark();
                toast.success(isBookmarked ? 'Removed from saved' : 'Saved');
              }}
              className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
            >
              <KagemiIcon name="bookmark" size={15} active={isBookmarked} className={isBookmarked ? 'text-[#f3e6cc]' : 'text-white/60'} />
              <span>{isBookmarked ? 'Unsave' : 'Save'}</span>
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={() => {
                if (typeof window !== 'undefined') {
                  navigator.clipboard.writeText(`${window.location.origin}/social?post=${post.id}`);
                  toast.success('Link copied');
                }
              }}
              className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
            >
              <Link2 size={14} className="text-white/60 shrink-0" />
              <span>Copy link</span>
            </DropdownMenuItem>

            <DropdownMenuItem
              onClick={async () => {
                const shareUrl = `${window.location.origin}/social?post=${post.id}`;
                if (typeof navigator !== 'undefined' && navigator.share) {
                  try {
                    await navigator.share({
                      title: `${authorDisplayName} on Kagemi`,
                      text: cleanContent.slice(0, 120),
                      url: shareUrl,
                    });
                    return;
                  } catch {}
                }
                navigator.clipboard.writeText(shareUrl);
                toast.success('Share link copied');
              }}
              className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
            >
              <KagemiIcon name="send" size={14} className="text-white/60 shrink-0" />
              <span>Share</span>
            </DropdownMenuItem>

            {cleanContent && (
              <DropdownMenuItem
                onClick={() => {
                  navigator.clipboard.writeText(cleanContent);
                  toast.success('Copied text');
                }}
                className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
              >
                <Copy size={14} className="text-white/60 shrink-0" />
                <span>Copy text</span>
              </DropdownMenuItem>
            )}

            <DropdownMenuSeparator className="my-1 bg-white/[0.06]" />

            {/* Group 2: Author vs Viewer Controls */}
            {isOwner ? (
              <DropdownMenuItem
                onClick={() => {
                  playGummyPop(0.25);
                  setIsPinned(!isPinned);
                  toast.success(isPinned ? 'Unpinned' : 'Pinned');
                }}
                className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
              >
                <Pin size={14} className={isPinned ? 'text-[#f3e6cc]' : 'text-white/60'} />
                <span>{isPinned ? 'Unpin' : 'Pin post'}</span>
              </DropdownMenuItem>
            ) : (
              <>
                <DropdownMenuItem
                  onClick={() => {
                    if (author?.username) {
                      window.location.href = `/profile/${author.username}`;
                    }
                  }}
                  className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
                >
                  <KagemiIcon name="user" size={15} className="text-white/60 shrink-0" />
                  <span>View profile</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={() => {
                    playGummyPop(0.22);
                    setIsMutedNotifs(!isMutedNotifs);
                    toast.success(isMutedNotifs ? 'Notifications on' : 'Notifications off');
                  }}
                  className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
                >
                  {isMutedNotifs ? (
                    <KagemiIcon name="bell" size={15} className="text-[#f3e6cc] shrink-0" />
                  ) : (
                    <BellOff size={14} className="text-white/60 shrink-0" />
                  )}
                  <span>{isMutedNotifs ? 'Notify me' : 'Mute alerts'}</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={() => {
                    playGummyPop(0.25);
                    hidePostForUser(post.id);
                    setIsHidden(true);
                    toast.info('Post hidden — fewer like this');
                  }}
                  className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
                >
                  <EyeOff size={14} className="text-white/60 shrink-0" />
                  <span>Not interested</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={() => {
                    playGummyPop(0.25);
                    const key = post.user_id || author?.username || '';
                    if (key) muteAuthorForDays(key, 30);
                    setIsHidden(true);
                    toast.success(`Muted ${authorDisplayName} for 30 days`);
                  }}
                  className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-white/90 hover:bg-white/[0.08] focus:bg-white/[0.08] cursor-pointer"
                >
                  <UserX size={14} className="text-white/60 shrink-0" />
                  <span className="truncate">Mute {authorDisplayName}</span>
                </DropdownMenuItem>
              </>
            )}

            <DropdownMenuSeparator className="my-1 bg-white/[0.06]" />

            {/* Group 3: Safety / Delete */}
            {isOwner && onDelete ? (
              <DropdownMenuItem
                onClick={onDelete}
                className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-rose-400 hover:bg-rose-500/14 focus:bg-rose-500/14 focus:text-rose-300 cursor-pointer"
              >
                <KagemiIcon name="trash" size={15} className="shrink-0" />
                <span>Delete</span>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                onClick={() => toast.success('Reported — thank you')}
                className="gap-2.5 rounded-[12px] px-2.5 py-1.5 text-[12.5px] font-medium text-rose-400 hover:bg-rose-500/14 focus:bg-rose-500/14 focus:text-rose-300 cursor-pointer"
              >
                <Flag size={14} className="shrink-0" />
                <span>Report</span>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Optional Post Title */}
      {postMeta?.header && (
        <div className="px-4 sm:px-5 pb-2">
          <h3 className="text-[19px] font-semibold leading-[1.25] tracking-[-0.015em] text-white">
            {postMeta.header}
          </h3>
        </div>
      )}

      {/* Spoiler Warning Shield */}
      {isSpoiler && !spoilerRevealed ? (
        <button
          type="button"
          onClick={() => {
            setSpoilerRevealed(true);
            playGummyPop(0.3);
          }}
          className="mx-4 sm:mx-5 my-2 flex w-[calc(100%-2rem)] sm:w-[calc(100%-2.5rem)] flex-col items-center justify-center gap-2.5 rounded-[22px] bg-white/[0.045] px-5 py-8 text-center transition-colors hover:bg-white/[0.07] cursor-pointer"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f3e6cc]/12 text-[#f3e6cc]">
            <EyeOff size={19} />
          </div>
          <div>
            <p className="text-[15px] font-semibold text-white">Contains spoilers</p>
            <p className="mt-0.5 text-[12.5px] text-white/48">
              Tap to reveal this anime or manga discussion.
            </p>
          </div>
          <span className="mt-1 rounded-full bg-[#f3e6cc] px-4 py-1.5 text-[12px] font-semibold text-[#161412]">
            Reveal post
          </span>
        </button>
      ) : (
        <>
          {isSpoiler && spoilerRevealed && (
            <div className="flex justify-end px-4 sm:px-5 pb-1">
              <button
                type="button"
                onClick={() => setSpoilerRevealed(false)}
                className="flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-[11.5px] text-white/60 transition-colors hover:bg-white/[0.12] hover:text-white cursor-pointer"
              >
                <Eye size={12} /> Hide spoiler
              </button>
            </div>
          )}

          {/* Caption Above */}
          {postMeta?.captionPos === 'above' && cleanContent && (
            <div className="px-4 sm:px-5 pb-3 text-[14.5px] leading-[1.6] text-white/86">
              <span className="whitespace-pre-wrap">
                <RenderMentions
                  content={
                    isExpanded || cleanContent.length <= 180
                      ? cleanContent
                      : `${cleanContent.slice(0, 180)}... `
                  }
                />
              </span>
              {cleanContent.length > 180 && (
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="ml-1 text-[13px] font-medium text-[#f3e6cc] hover:underline cursor-pointer"
                >
                  {isExpanded ? 'less' : 'more'}
                </button>
              )}
            </div>
          )}

          {/* Media Carousel */}
          {post.images && post.images.length > 0 && (
            <div
              className="relative mx-3 sm:mx-4 overflow-hidden rounded-[22px] bg-black/50 select-none cursor-pointer"
              onDoubleClick={handleDoubleTap}
            >
              {failedImages[activeImageIdx] ? (
                <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-white/[0.03] p-8 text-center text-white/40">
                  <ImageIcon size={28} className="opacity-45" />
                  <span className="text-[13px] font-medium text-white/60">Image unavailable</span>
                  <span className="max-w-xs text-[12px] text-white/38">
                    The external image host removed or expired this file.
                  </span>
                </div>
              ) : (
                <img
                  src={resolvePostImg(activeImageIdx)}
                  alt="Post media"
                  referrerPolicy="no-referrer"
                  onError={() => handlePostImgError(activeImageIdx)}
                  loading="lazy"
                  className="max-h-[560px] w-full object-cover"
                  onClick={() => onImageClick && onImageClick(resolvePostImg(activeImageIdx))}
                />
              )}

              <AnimatePresence>
                {showHeartAnim && (
                  <motion.div
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1.15, opacity: 1 }}
                    exit={{ scale: 0.85, opacity: 0 }}
                    transition={{ type: 'spring', damping: 16 }}
                    className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
                  >
                    <Heart size={88} className="fill-white text-white drop-shadow-[0_12px_30px_rgba(0,0,0,0.65)]" />
                  </motion.div>
                )}
              </AnimatePresence>

              {post.images.length > 1 && (
                <>
                  <div className="absolute right-3 top-3 z-10 rounded-full bg-black/60 px-3 py-1 text-[11.5px] font-medium text-white backdrop-blur-md">
                    {activeImageIdx + 1} / {post.images.length}
                  </div>
                  <div className="absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1.5">
                    {post.images.map((_: any, idx: number) => (
                      <button
                        key={idx}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveImageIdx(idx);
                        }}
                        className={cn(
                          'h-1.5 rounded-full transition-all cursor-pointer',
                          activeImageIdx === idx
                            ? 'w-5 bg-[#f3e6cc]'
                            : 'w-1.5 bg-white/45 hover:bg-white/80'
                        )}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Attached Anime Card */}
          {attachedMedia && (
            <div className="mx-4 sm:mx-5 my-3 flex items-center justify-between gap-3 rounded-[22px] bg-white/[0.045] p-3">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={attachedMedia.image}
                  alt={attachedMedia.title}
                  className="h-16 w-12 shrink-0 rounded-[12px] object-cover"
                />
                <div className="min-w-0">
                  <div className="mb-0.5 flex items-center gap-2 text-[11.5px] text-white/50">
                    <span className="flex items-center gap-1 text-[#f3e6cc]">
                      <ChibiAnimeIcon size={12} className="shrink-0" />
                      {attachedMedia.type || 'Anime'}
                    </span>
                    {attachedMedia.score && (
                      <span className="flex items-center gap-1 text-white/65">
                        <Star size={11} className="fill-[#f3e6cc] text-[#f3e6cc]" />
                        {attachedMedia.score}
                      </span>
                    )}
                  </div>
                  <h5 className="truncate text-[14.5px] font-semibold text-white">
                    {attachedMedia.title}
                  </h5>
                </div>
              </div>
              <Link
                href={`/search?q=${encodeURIComponent(attachedMedia.title)}`}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-4 text-[12.5px] font-semibold text-[#09090b] transition-transform hover:scale-[1.03] active:scale-95"
              >
                <Play size={12} className="fill-current" />
                <span className="hidden sm:inline">Stream</span>
              </Link>
            </div>
          )}

          {/* Poll / Quiz Widget */}
          {localPoll && (
            <div className="mx-4 sm:mx-5 my-3 space-y-3 rounded-[22px] bg-white/[0.04] p-4">
              <div className="flex items-center justify-between text-[12px]">
                <span className="flex items-center gap-1.5 font-medium text-[#f3e6cc]">
                  {localPoll.type === 'quiz' ? <HelpCircle size={14} /> : <BarChart2 size={14} />}
                  {localPoll.type === 'quiz' ? 'Trivia Quiz' : 'Community Poll'}
                </span>
                <span className="text-white/45">
                  {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                </span>
              </div>

              <h4 className="text-[15px] font-semibold leading-snug text-white">
                {localPoll.question}
              </h4>

              <div className="space-y-2">
                {localPoll.options.map((opt, idx) => {
                  const voteCount = opt.votes?.length || 0;
                  const percentage = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
                  const isSelected = userVotedIdx === idx;
                  const isCorrect =
                    localPoll.type === 'quiz' && localPoll.correctOptionIndex === idx;
                  const isWrongSelection =
                    hasUserVoted && isSelected && !isCorrect && localPoll.type === 'quiz';

                  return (
                    <button
                      key={idx}
                      disabled={hasUserVoted}
                      onClick={() => handleVote(idx)}
                      className={cn(
                        'relative flex w-full items-center justify-between overflow-hidden rounded-full px-4 py-3 text-left text-[13.5px] font-medium transition-all cursor-pointer',
                        hasUserVoted
                          ? isCorrect
                            ? 'bg-[#2dd4bf]/14 text-[#5eead4]'
                            : isWrongSelection
                              ? 'bg-rose-500/14 text-rose-300'
                              : 'bg-white/[0.05] text-white/75'
                          : 'bg-white/[0.06] text-white hover:bg-white/[0.11] active:scale-[0.99]'
                      )}
                    >
                      {hasUserVoted && (
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${percentage}%` }}
                          transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
                          className={cn(
                            'absolute bottom-0 left-0 top-0 opacity-20',
                            isCorrect
                              ? 'bg-[#2dd4bf]'
                              : isWrongSelection
                                ? 'bg-rose-400'
                                : 'bg-[#f3e6cc]'
                          )}
                        />
                      )}

                      <span className="relative z-10 flex min-w-0 items-center gap-2 pr-2">
                        {hasUserVoted && isCorrect && <CheckCircle2 size={15} className="shrink-0" />}
                        {hasUserVoted && isWrongSelection && <XCircle size={15} className="shrink-0" />}
                        <span className="truncate">{opt.text}</span>
                      </span>

                      {hasUserVoted && (
                        <span className="relative z-10 shrink-0 text-[12.5px] font-semibold">
                          {percentage}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Caption Below / Text-Only */}
          {postMeta?.captionPos !== 'above' && cleanContent && (
            <div className="px-4 sm:px-5 pt-3 pb-2 text-[14.5px] leading-[1.6] text-white/86">
              {post.images && post.images.length > 0 && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    window.location.href = `/profile/${author?.username}`;
                  }}
                  className="mr-2 font-semibold text-white hover:underline cursor-pointer"
                >
                  {authorDisplayName}
                </span>
              )}
              <span className="whitespace-pre-wrap">
                <RenderMentions
                  content={
                    isExpanded || cleanContent.length <= 180
                      ? cleanContent
                      : `${cleanContent.slice(0, 180)}... `
                  }
                />
              </span>
              {cleanContent.length > 180 && (
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="ml-1 text-[13px] font-medium text-[#f3e6cc] hover:underline cursor-pointer"
                >
                  {isExpanded ? 'less' : 'more'}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* Dedicated Like & Comment Counts Row */}
      <div className="flex items-center justify-between px-4 sm:px-5 pt-2 pb-1 text-[12.5px] font-medium text-white/52">
        <div className="flex items-center gap-1.5">
          {likesCount > 0 ? (
            <>
              <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
                <KagemiIcon name="heart" size={11} active />
              </span>
              <span>
                {likesCount.toLocaleString()} {likesCount === 1 ? 'like' : 'likes'}
              </span>
            </>
          ) : (
            <span className="text-white/35">Be the first to like</span>
          )}
        </div>

        <button
          type="button"
          onClick={handleToggleExpandComments}
          className="transition-colors hover:text-white cursor-pointer"
        >
          {commentsCount > 0
            ? `${commentsCount.toLocaleString()} ${commentsCount === 1 ? 'comment' : 'comments'}`
            : '0 comments'}
        </button>
      </div>

      {/* Action Bar */}
      <div className="relative flex items-center justify-between px-3 sm:px-4 pt-1.5 pb-1.5 text-white/55">
        <AnimatePresence>
          {showReactionTray && (
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.92 }}
              animate={{ opacity: 1, y: -50, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 460, damping: 28 }}
              className="absolute left-3 z-40 flex items-center gap-1 rounded-full bg-[#16161b]/95 p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.75)] backdrop-blur-2xl select-none"
            >
              {ANIME_REACTIONS.map((react) => (
                <motion.button
                  key={react.id}
                  whileHover={{ scale: 1.28, y: -3 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => handleSelectReaction(react)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-lg transition-colors hover:bg-white/10 cursor-pointer"
                  title={react.label}
                >
                  {react.emoji}
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex items-center gap-1.5">
          <motion.button
            variants={atraxSquishTapVariants}
            initial="initial"
            whileHover="hover"
            whileTap="tap"
            onClick={() => {
              playGummyPop(0.35);
              onLike();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setShowReactionTray(!showReactionTray);
            }}
            className={cn(
              'flex h-9 items-center gap-1.5 rounded-full bg-white/[0.045] px-3.5 text-[13px] font-medium transition-colors hover:bg-white/[0.1] cursor-pointer',
              post.is_liked_by_user ? 'bg-rose-500/14 text-rose-400 hover:bg-rose-500/20' : 'text-white/75 hover:text-white'
            )}
            title="Like (right-click for reactions)"
          >
            <KagemiIcon name="heart" size={18} active={Boolean(post.is_liked_by_user)} />
            <span>{likesCount > 0 ? likesCount.toLocaleString() : 'Like'}</span>
            {activeReaction && (
              <span className="text-[13px]">
                {ANIME_REACTIONS.find((r) => r.id === activeReaction)?.emoji}
              </span>
            )}
          </motion.button>

          <motion.button
            variants={atraxChipTapVariants}
            initial="initial"
            whileHover="hover"
            whileTap="tap"
            onClick={handleToggleExpandComments}
            className={cn(
              'flex h-9 items-center gap-1.5 rounded-full bg-white/[0.045] px-3.5 text-[13px] font-medium transition-colors hover:bg-white/[0.1] cursor-pointer',
              isCommentsExpanded ? 'bg-white/[0.11] text-white' : 'text-white/75 hover:text-white'
            )}
            title="Comments"
          >
            <KagemiIcon name="message" size={18} active={isCommentsExpanded} />
            <span>{commentsCount > 0 ? commentsCount.toLocaleString() : 'Comment'}</span>
          </motion.button>

          <motion.button
            variants={atraxChipTapVariants}
            initial="initial"
            whileHover="hover"
            whileTap="tap"
            onClick={handleRepost}
            className={cn(
              'flex h-9 items-center gap-1.5 rounded-full bg-white/[0.045] px-3 text-[13px] font-medium transition-colors hover:bg-white/[0.1] cursor-pointer',
              hasReposted ? 'bg-[#2dd4bf]/14 text-[#5eead4] hover:bg-[#2dd4bf]/20' : 'text-white/75 hover:text-white'
            )}
            title="Repost"
          >
            <KagemiIcon name="repeat" size={18} />
            {repostCount > 0 && <span>{repostCount}</span>}
          </motion.button>

          <PostShareModal
            post={post}
            trigger={
              <motion.button
                variants={atraxChipTapVariants}
                initial="initial"
                whileHover="hover"
                whileTap="tap"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.045] text-white/75 transition-colors hover:bg-white/[0.1] hover:text-white cursor-pointer"
                title="Share"
              >
                <KagemiIcon name="send" size={17} />
              </motion.button>
            }
          />
        </div>

        <motion.button
          variants={atraxChipTapVariants}
          initial="initial"
          whileHover="hover"
          whileTap="tap"
          onClick={() => {
            playGummyPop(0.3);
            setIsBookmarked(!isBookmarked);
            if (onBookmark) onBookmark();
            toast.success(isBookmarked ? 'Removed from saved' : 'Saved');
          }}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.045] transition-colors hover:bg-white/[0.1] cursor-pointer',
            isBookmarked ? 'bg-[#f3e6cc]/16 text-[#f3e6cc] hover:bg-[#f3e6cc]/22' : 'text-white/75 hover:text-white'
          )}
          title="Save post"
        >
          <KagemiIcon name="bookmark" size={18} active={isBookmarked} />
        </motion.button>
      </div>

      {/* Facebook-Style Inline Comments System (Desktop, Tablet & Mobile) */}
      {(() => {
        const rawPreview: any[] =
          Array.isArray(post.preview_comments) && post.preview_comments.length > 0
            ? post.preview_comments
            : post.latest_comment
              ? [post.latest_comment]
              : [];

        const visibleComments: any[] = isCommentsExpanded
          ? inlineComments
          : rawPreview.slice(0, 2);

        const renderCommentRow = (c: any, isReply = false) => {
          const contentLines = (c.content || '').split('\n');
          const mediaRegex = /^(https?:\/\/.*\.(?:png|jpg|jpeg|gif|webp)(?:\?.*)?)$/i;
          const textLines = contentLines.filter((line: string) => !mediaRegex.test(line.trim()));
          const mediaLines = contentLines.filter((line: string) => mediaRegex.test(line.trim()));
          const commentAuthor = c.user || c.profiles;
          const authorName = getDisplayName(commentAuthor, 'Member');
          const isCommentLiked = Boolean(likedCommentIds[c.id]);

          return (
            <div key={c.id} className="space-y-2">
              <div className="flex items-start gap-2.5">
                <ProfileAvatar
                  profile={commentAuthor}
                  className={cn(isReply ? 'h-6 w-6' : 'h-8 w-8', 'mt-0.5 shrink-0')}
                />
                <div className="min-w-0 flex-1">
                  <div className="inline-block max-w-full rounded-[20px] bg-white/[0.042] px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="text-[13px] font-semibold leading-tight text-white">
                        {authorName}
                      </span>
                      <UserTitleBadge user={commentAuthor} variant="bracket" className="text-[11px]" />
                    </div>
                    {textLines.length > 0 && (
                      <p className="mt-0.5 break-words text-[13.5px] leading-[1.48] text-white/82">
                        <RenderMentions content={textLines.join(' ')} />
                      </p>
                    )}
                    {mediaLines.map((line: string, mIdx: number) => (
                      <img
                        key={mIdx}
                        src={line.trim()}
                        alt="Comment media"
                        className="mt-2 max-h-40 w-auto rounded-[14px] object-cover"
                      />
                    ))}
                  </div>

                  {/* Comment Meta Row: Time · Like · Reply */}
                  <div className="mt-1 flex items-center gap-3.5 pl-3 text-[11.5px] font-medium text-white/42">
                    {c.created_at && (
                      <span>{formatDistanceToNow(new Date(c.created_at), { addSuffix: false })}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        playGummyPop(0.22);
                        setLikedCommentIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }));
                      }}
                      className={cn(
                        'transition-colors hover:text-white cursor-pointer',
                        isCommentLiked && 'text-rose-400 font-semibold'
                      )}
                    >
                      {isCommentLiked ? 'Liked' : 'Like'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playGummyPop(0.2);
                        setReplyTarget({ id: c.id, name: authorName });
                        setIsCommentsExpanded(true);
                        setTimeout(() => replyInputRef.current?.focus(), 40);
                      }}
                      className="transition-colors hover:text-[#f3e6cc] cursor-pointer"
                    >
                      Reply
                    </button>
                  </div>
                </div>
              </div>

              {/* Nested Replies */}
              {Array.isArray(c.replies) && c.replies.length > 0 && (
                <div className="ml-8 space-y-2 border-l border-white/[0.08] pl-3 sm:ml-10 sm:pl-4">
                  {c.replies.map((r: any) => renderCommentRow(r, true))}
                </div>
              )}
            </div>
          );
        };

        return (
          <div className="space-y-3 px-4 pb-4 pt-2 sm:px-5">
            {/* Expand / Collapse toggle */}
            {commentsCount > 0 && (commentsCount > 2 || isCommentsExpanded) && (
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleToggleExpandComments}
                  className="text-[12.5px] font-medium text-white/55 transition-colors hover:text-[#f3e6cc] cursor-pointer"
                >
                  {isCommentsExpanded
                    ? 'Hide comments'
                    : `View all ${commentsCount.toLocaleString()} comments`}
                </button>
                {isCommentsExpanded && (
                  <button
                    type="button"
                    onClick={onComment}
                    className="text-[12px] font-medium text-white/38 transition-colors hover:text-white cursor-pointer"
                  >
                    Open full view
                  </button>
                )}
              </div>
            )}

            {/* Loading spinner while expanding inline */}
            {isCommentsExpanded && isLoadingInline ? (
              <div className="flex items-center gap-2 py-2 text-[12.5px] text-white/45">
                <Loader2 size={14} className="animate-spin text-[#f3e6cc]" />
                <span>Loading comments...</span>
              </div>
            ) : (
              visibleComments.length > 0 && (
                <AnimatePresence initial={false}>
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                    className="space-y-2.5"
                  >
                    {visibleComments.map((c: any) => renderCommentRow(c, false))}
                  </motion.div>
                </AnimatePresence>
              )
            )}

            {/* Active Inline Reply Target Pill */}
            {replyTarget && (
              <div className="flex items-center justify-between rounded-full bg-[#f3e6cc]/12 px-3.5 py-1.5 text-[12px] text-[#f3e6cc]">
                <span className="flex items-center gap-1.5 truncate">
                  <CornerDownRight size={13} className="shrink-0" />
                  <span>
                    Replying to <strong>{replyTarget.name}</strong>
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTarget(null)}
                  className="ml-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Borderless Facebook-Style Comment Composer Pill */}
            <form onSubmit={handleSendQuickReply} className="flex items-center gap-2 pt-0.5">
              <input
                ref={replyInputRef}
                type="text"
                value={quickReply}
                onChange={(e) => setQuickReply(e.target.value)}
                placeholder={replyTarget ? `Reply to ${replyTarget.name}...` : 'Write a comment...'}
                className="h-10 flex-1 rounded-full bg-white/[0.045] px-4 text-[13px] text-white placeholder-white/35 outline-none transition-colors focus:bg-white/[0.08]"
              />
              {quickReply.trim() && (
                <motion.button
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  disabled={isSendingQuickReply}
                  type="submit"
                  className="flex h-10 shrink-0 items-center justify-center rounded-full bg-[#f3e6cc] px-4 text-[12.5px] font-semibold text-[#161412] transition-all hover:bg-[#faf2e1] disabled:opacity-50 cursor-pointer"
                >
                  {isSendingQuickReply ? <Loader2 size={14} className="animate-spin" /> : 'Post'}
                </motion.button>
              )}
            </form>
          </div>
        );
      })()}
    </article>
  );
}
