"use client";

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  X,
  CornerDownRight,
  MessageSquare,
  Image as ImageIcon,
  Smile,
  Loader2,
  Search,
} from 'lucide-react';
import ProfileAvatar from '@/components/User/ProfileAvatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDistanceToNow } from 'date-fns';
import { RoleTitleBadge } from '@/components/ui/RoleTitleBadge';
import { toast } from '@/lib/toast';
import { useAuth } from '@/context/AuthContext';
import { ImageAPI } from '@/lib/api';
import { useMentions } from '@/hooks/useMentions';
import MentionDropdown from '@/components/ui/MentionDropdown';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { getDisplayName, getUsernameHandle } from '@/lib/identity';
import { cn } from '@/lib/utils';

export interface NholmCommentsModalProps {
  post: any | null;
  comments: any[];
  onClose: () => void;
  onPostComment: (content: string, parentId?: string | null) => Promise<void>;
  user: any;
}

const TENOR_API_KEY = 'LIVDSRZULELA';

export default function NholmCommentsModal({
  post,
  comments,
  onClose,
  onPostComment,
  user,
}: NholmCommentsModalProps) {
  const { profile } = useAuth();
  const [commentText, setCommentText] = useState('');
  const [commentMedia, setCommentMedia] = useState<string | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [showStickerTray, setShowStickerTray] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [gifSearchQuery, setGifSearchQuery] = useState('anime');
  const [gifResults, setGifResults] = useState<Array<{ id: string; url: string; preview: string }>>([]);
  const [gifLoading, setGifLoading] = useState(false);

  const {
    mentionState,
    handleKeyDown: handleMentionKeyDown,
    insertMention,
  } = useMentions(commentText, (username) => {
    setCommentText(() => insertMention(username));
  });

  const fetchGifs = useCallback(async (query: string) => {
    setGifLoading(true);
    try {
      const endpoint = query.trim()
        ? `https://g.tenor.com/v1/search?q=${encodeURIComponent(query)}&key=${TENOR_API_KEY}&limit=20`
        : `https://g.tenor.com/v1/trending?key=${TENOR_API_KEY}&limit=20`;
      const res = await fetch(endpoint);
      const json = await res.json();
      const gifs = (json.results || []).map((g: any) => ({
        id: g.id,
        url: g.media[0].gif.url,
        preview: g.media[0].tinygif.url,
      }));
      setGifResults(gifs);
    } catch {
      setGifResults([
        { id: '1', url: 'https://media.giphy.com/media/13Zvh1URhmgW08/giphy.gif', preview: 'https://media.giphy.com/media/13Zvh1URhmgW08/giphy.gif' },
        { id: '2', url: 'https://media.giphy.com/media/26FmRaDmg8f6r9F04/giphy.gif', preview: 'https://media.giphy.com/media/26FmRaDmg8f6r9F04/giphy.gif' },
        { id: '3', url: 'https://media.giphy.com/media/CchzkJJ6UrJGw/giphy.gif', preview: 'https://media.giphy.com/media/CchzkJJ6UrJGw/giphy.gif' },
        { id: '4', url: 'https://media.giphy.com/media/L3vO8E2RzK0Zq/giphy.gif', preview: 'https://media.giphy.com/media/L3vO8E2RzK0Zq/giphy.gif' },
      ]);
    } finally {
      setGifLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showStickerTray) {
      fetchGifs(gifSearchQuery);
    }
  }, [showStickerTray, fetchGifs, gifSearchQuery]);

  if (!post) return null;

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingMedia(true);
    try {
      const url = await ImageAPI.uploadImage(file);
      setCommentMedia(url);
    } catch {
      toast.error('Failed to upload image');
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleSubmit = async () => {
    if ((!commentText.trim() && !commentMedia) || isSubmitting) return;
    setIsSubmitting(true);
    try {
      let finalContent = commentText.trim();
      if (commentMedia) {
        finalContent = finalContent ? `${finalContent}\n${commentMedia}` : commentMedia;
      }
      await onPostComment(finalContent, replyTarget?.id || null);
      setCommentText('');
      setCommentMedia(null);
      setReplyTarget(null);
      setShowStickerTray(false);
    } catch {
      toast.error('Failed to post comment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const strippedContent = (post.content || '')
    .replace(/<!--POLL_DATA:.*?-->/g, '')
    .replace(/<!--MEDIA_ATTACH:.*?-->/g, '')
    .replace(/<!--SPOILER:.*?-->/g, '')
    .replace(/<!--POST_META:.*?-->/g, '')
    .trim();

  return (
    <Dialog open={!!post} onOpenChange={() => onClose()}>
      <DialogContent className="z-[2000] flex h-[84vh] max-h-[700px] w-[93vw] max-w-5xl flex-col overflow-hidden rounded-[32px] border-0 bg-[#0d0d10]/95 p-0 text-white shadow-[0_32px_96px_rgba(0,0,0,0.78)] backdrop-blur-2xl !top-[7.5vh] !translate-y-0 md:flex-row [&>button]:right-4 [&>button]:top-4 [&>button]:rounded-full [&>button]:bg-white/[0.06] [&>button]:p-1.5 [&>button]:text-white/60 hover:[&>button]:bg-white/[0.14] hover:[&>button]:text-white">
        <DialogTitle className="sr-only">Post Comments</DialogTitle>

        {/* Left Side: Post Media Preview */}
        <div className="relative hidden flex-1 items-center justify-center overflow-hidden bg-black/45 p-6 md:flex">
          {post.images && post.images.length > 0 ? (
            <img
              src={getOptimizedImageUrl(post.images[0])}
              loading="lazy"
              alt="Post attachment"
              className="max-h-full max-w-full rounded-[22px] object-contain shadow-2xl"
            />
          ) : (
            <div className="max-w-sm space-y-4 text-center">
              <div className="flex justify-center">
                <ProfileAvatar profile={post.user} className="h-16 w-16" />
              </div>
              <div className="flex items-center justify-center gap-2">
                <h4 className="text-[16px] font-semibold text-white">{getDisplayName(post.user, 'Member')}</h4>
                <RoleTitleBadge role={post.user?.role} adminTitle={post.user?.admin_title} variant="pill" />
              </div>
              {strippedContent && (
                <p className="text-[14px] leading-[1.6] text-white/70">{strippedContent}</p>
              )}
            </div>
          )}
        </div>

        {/* Right Side: Comments Stream & Sticky Composer */}
        <div className="flex h-full w-full flex-col bg-white/[0.02] md:w-[430px]">
          <DialogHeader className="flex shrink-0 flex-row items-center gap-3 px-5 py-4 space-y-0">
            <ProfileAvatar profile={post.user} className="h-9 w-9 shrink-0" />
            <div className="min-w-0 flex-1 text-left">
              <div className="flex items-center gap-1.5 truncate">
                <span className="truncate text-[14px] font-semibold text-white">
                  {getDisplayName(post.user, 'Member')}
                </span>
                <RoleTitleBadge role={post.user?.role} adminTitle={post.user?.admin_title} variant="pill" className="shrink-0" />
              </div>
              <p className="truncate text-[12px] text-white/42">
                {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
              </p>
            </div>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-2 custom-scrollbar">
            {strippedContent && (
              <div className="flex gap-3 rounded-[20px] bg-white/[0.035] p-3.5">
                <ProfileAvatar profile={post.user} className="h-8 w-8 shrink-0" />
                <div className="space-y-1 text-[13.5px]">
                  <p className="leading-[1.55] text-white/82">
                    <span className="mr-1.5 font-semibold text-white">{getDisplayName(post.user, 'Member')}</span>
                    {strippedContent}
                  </p>
                  <span className="block text-[11.5px] text-white/38">
                    {formatDistanceToNow(new Date(post.created_at), { addSuffix: false })}
                  </span>
                </div>
              </div>
            )}

            {comments.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center text-white/45">
                <MessageSquare size={26} className="mb-2.5 text-[#f3e6cc]/60" />
                <p className="text-[14px] font-medium text-white/70">No comments yet</p>
                <p className="mt-0.5 text-[12.5px]">Start the conversation below.</p>
              </div>
            ) : (
              [...comments].reverse().map((c) => (
                <NholmCommentBubble
                  key={c.id}
                  comment={c}
                  onReply={(id, name) => setReplyTarget({ id, name })}
                />
              ))
            )}
          </div>

          {/* Sticky Comment Input */}
          <div className="shrink-0 space-y-2.5 bg-white/[0.025] px-4 py-3.5 backdrop-blur-xl">
            {replyTarget && (
              <div className="flex items-center justify-between rounded-full bg-[#f3e6cc]/12 px-3.5 py-1.5 text-[12px] text-[#f3e6cc]">
                <span className="flex items-center gap-1.5">
                  <CornerDownRight size={13} /> Replying to <strong>@{replyTarget.name}</strong>
                </span>
                <button
                  onClick={() => setReplyTarget(null)}
                  className="rounded-full p-0.5 text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {commentMedia && (
              <div className="relative inline-block overflow-hidden rounded-[16px]">
                <img src={commentMedia} alt="Attachment" className="h-20 w-20 object-cover" />
                <button
                  type="button"
                  onClick={() => setCommentMedia(null)}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white hover:bg-white hover:text-[#09090b] cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {showStickerTray && (
              <div className="overflow-hidden rounded-[22px] bg-white/[0.05]">
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <Search size={14} className="shrink-0 text-white/40" />
                  <input
                    type="text"
                    value={gifSearchQuery}
                    onChange={(e) => setGifSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') fetchGifs(gifSearchQuery);
                    }}
                    placeholder="Search GIFs..."
                    className="flex-1 bg-transparent text-[13px] text-white placeholder-white/38 focus:outline-none"
                  />
                  <button
                    onClick={() => fetchGifs(gifSearchQuery)}
                    className="rounded-full bg-white/[0.08] px-3 py-1 text-[11.5px] font-medium text-[#f3e6cc] hover:bg-white/[0.15] cursor-pointer"
                  >
                    Search
                  </button>
                </div>
                {gifLoading ? (
                  <div className="flex h-16 items-center justify-center">
                    <Loader2 size={18} className="animate-spin text-[#f3e6cc]" />
                  </div>
                ) : (
                  <div className="flex gap-2 overflow-x-auto px-3 pb-3 no-scrollbar">
                    {gifResults.map((gif) => (
                      <img
                        key={gif.id}
                        src={gif.preview}
                        alt="GIF"
                        onClick={() => {
                          setCommentMedia(gif.url);
                          setShowStickerTray(false);
                        }}
                        className="h-14 w-auto shrink-0 rounded-[12px] object-cover transition-transform hover:scale-105 cursor-pointer"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="relative flex items-center gap-2">
              <ProfileAvatar profile={profile || user?.user_metadata || user} className="h-8 w-8 shrink-0" />

              <MentionDropdown
                suggestions={mentionState.users}
                selectedIndex={mentionState.selectedIndex}
                onSelect={(username) => setCommentText(insertMention(username))}
                isFetching={false}
                position="top"
              />

              <div className="flex h-11 flex-1 items-center rounded-full bg-white/[0.06] px-3.5 transition-colors focus-within:bg-white/[0.09]">
                <input
                  id="comment-input-field"
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => {
                    if (handleMentionKeyDown(e as any)) return;
                    if (e.key === 'Enter') handleSubmit();
                  }}
                  placeholder={`Reply to @${post.user?.username || 'user'}...`}
                  className="flex-1 bg-transparent text-[13.5px] text-white placeholder-white/38 focus:outline-none"
                />

                <div className="ml-1 flex shrink-0 items-center gap-0.5">
                  <label className="flex h-8 w-8 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/10 hover:text-white cursor-pointer">
                    {isUploadingMedia ? (
                      <Loader2 size={15} className="animate-spin text-[#f3e6cc]" />
                    ) : (
                      <ImageIcon size={15} />
                    )}
                    <input type="file" accept="image/*" hidden onChange={handleMediaUpload} />
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowStickerTray(!showStickerTray)}
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/10 cursor-pointer',
                      showStickerTray ? 'text-[#f3e6cc]' : 'text-white/50 hover:text-white'
                    )}
                  >
                    <Smile size={15} />
                  </button>
                </div>
              </div>

              <button
                onClick={handleSubmit}
                disabled={(!commentText.trim() && !commentMedia) || isSubmitting}
                className="h-11 shrink-0 rounded-full bg-[#f3e6cc] px-4 text-[13px] font-semibold text-[#161412] transition-all hover:bg-[#faf2e1] disabled:opacity-35 cursor-pointer"
              >
                Post
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function flattenReplies(replies: any[], parentUsername?: string): any[] {
  let flat: any[] = [];
  if (!replies || replies.length === 0) return flat;

  for (const r of replies) {
    flat.push({
      ...r,
      replyToUser: parentUsername || r.reply_to_username || r.parent_username,
    });
    if (r.replies && r.replies.length > 0) {
      flat = flat.concat(flattenReplies(r.replies, r.user?.username || r.user?.name || 'User'));
    }
  }
  return flat;
}

function NholmCommentBubble({
  comment,
  onReply,
  isReply = false,
}: {
  comment: any;
  onReply: (id: string, name: string) => void;
  isReply?: boolean;
}) {
  const [likesCount, setLikesCount] = useState(comment.likes_count || 0);
  const [hasLiked, setHasLiked] = useState(false);

  const flatChildReplies = useMemo(() => {
    if (isReply) return [];
    return flattenReplies(comment.replies || [], comment.user?.username || 'User');
  }, [comment.replies, comment.user?.username, isReply]);

  return (
    <div className="flex items-start gap-2.5 text-[13.5px]">
      <ProfileAvatar
        profile={comment.user}
        className={cn(isReply ? 'h-6 w-6' : 'h-8 w-8', 'mt-0.5 shrink-0 cursor-pointer')}
      />

      <div className="min-w-0 flex-1 space-y-1">
        <div className="leading-[1.5] text-white/82">
          <span className="mr-1.5 font-semibold text-white hover:underline cursor-pointer">
            {getDisplayName(comment.user, 'User')}
          </span>
          <RoleTitleBadge
            role={comment.user?.role}
            adminTitle={comment.user?.admin_title}
            variant="pill"
            className="mr-1.5 -mt-0.5 inline-flex align-middle"
          />
          {isReply && comment.replyToUser && (
            <span className="mr-1.5 font-medium text-[#f3e6cc]">@{comment.replyToUser}</span>
          )}
          <span>
            {(comment.content || '').split('\n').map((line: string, idx: number) => {
              const isMedia = /^(https?:\/\/.*\.(?:png|jpg|jpeg|gif|webp)(?:\?.*)?)$/i.test(
                line.trim()
              );
              if (isMedia) {
                return (
                  <img
                    key={idx}
                    src={line.trim()}
                    alt="Comment media"
                    className="mt-2 max-h-44 rounded-[16px] object-cover transition-transform hover:scale-[1.02] cursor-pointer"
                    onClick={() => window.open(line.trim(), '_blank')}
                  />
                );
              }
              return (
                <span key={idx} className="block">
                  {line}
                </span>
              );
            })}
          </span>
        </div>

        <div className="flex items-center gap-3.5 text-[11.5px] font-medium text-white/42">
          <span>{formatDistanceToNow(new Date(comment.created_at), { addSuffix: false })}</span>
          <button
            onClick={() => {
              setHasLiked(!hasLiked);
              setLikesCount((prev: number) => (hasLiked ? prev - 1 : prev + 1));
            }}
            className={cn('transition-colors hover:text-white cursor-pointer', hasLiked && 'text-rose-400')}
          >
            {likesCount > 0 ? `${likesCount} ${likesCount === 1 ? 'like' : 'likes'}` : 'Like'}
          </button>
          <button
            onClick={() => onReply(comment.id, comment.user?.username || 'User')}
            className="transition-colors hover:text-white cursor-pointer"
          >
            Reply
          </button>
        </div>

        {!isReply && flatChildReplies.length > 0 && (
          <div className="mt-3 space-y-3 border-l border-white/[0.08] pl-4 sm:pl-5">
            {flatChildReplies.map((reply: any) => (
              <NholmCommentBubble key={reply.id} comment={reply} onReply={onReply} isReply />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
